// Package passkey checks WebAuthn registrations and sign-ins (passkeys). It asks for no
// attestation, so the browser's own decoding of the new key (getPublicKey, DER) is enough and no
// CBOR is needed: a registration is only ever made by the signed-in owner of the account.
package passkey

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"net"
	"net/url"
	"strings"
	"time"
)

// COSE numbers of the accepted signature algorithms.
const (
	ES256 = -7
	RS256 = -257 // Windows Hello with a TPM
)

// ChallengeTTL is how long a registration or sign-in may take.
const ChallengeTTL = 5 * time.Minute

const (
	flagPresent  = 0x01 // somebody touched the authenticator
	flagVerified = 0x04 // fingerprint, face or PIN checked
	flagAttested = 0x40 // a new credential follows
)

// Errors shown to the user.
var (
	ErrNoOrigin  = errors.New("Der Browser hat keine Adresse mitgeschickt.")
	ErrIPAddress = errors.New("Passkeys brauchen einen Hostnamen – über eine IP-Adresse gehen sie nicht.")
	ErrInsecure  = errors.New("Passkeys brauchen HTTPS.")
)

var enc = base64.RawURLEncoding

// Origin checks the Origin header of a request and returns it in normal form together with the
// host name passkeys are bound to (the relying party ID).
func Origin(header string) (origin, rpID string, err error) {
	u, e := url.Parse(strings.ToLower(strings.TrimSpace(header)))
	if e != nil || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") {
		return "", "", ErrNoOrigin
	}
	rpID = u.Hostname()
	if net.ParseIP(rpID) != nil {
		return "", "", ErrIPAddress
	}
	local := rpID == "localhost" || strings.HasSuffix(rpID, ".localhost")
	if u.Scheme != "https" && !(u.Scheme == "http" && local) {
		return "", "", ErrInsecure
	}
	return u.Scheme + "://" + u.Host, rpID, nil
}

// Challenger issues challenges that carry their own proof (time, nonce, HMAC), so that visitors
// asking for a sign-in take up no memory. The purpose binds a challenge to what it was made for.
type Challenger struct{ key []byte }

// NewChallenger makes a Challenger with a random key: challenges end with the process.
func NewChallenger() *Challenger {
	k := make([]byte, 32)
	_, _ = rand.Read(k)
	return &Challenger{key: k}
}

func (c *Challenger) mac(purpose string, head []byte) []byte {
	m := hmac.New(sha256.New, c.key)
	m.Write(head) // fixed length
	m.Write([]byte(purpose))
	return m.Sum(nil)
}

// New returns a challenge (base64url) for a purpose.
func (c *Challenger) New(purpose string, now time.Time) string {
	head := make([]byte, 24)
	binary.BigEndian.PutUint64(head, uint64(now.Unix()))
	_, _ = rand.Read(head[8:])
	return enc.EncodeToString(append(head, c.mac(purpose, head)...))
}

// Valid reports whether the challenge was issued for the purpose and has not run out.
func (c *Challenger) Valid(challenge, purpose string, now time.Time) bool {
	b, err := enc.DecodeString(challenge)
	if err != nil || len(b) != 24+sha256.Size || !hmac.Equal(b[24:], c.mac(purpose, b[:24])) {
		return false
	}
	age := now.Sub(time.Unix(int64(binary.BigEndian.Uint64(b)), 0))
	return age >= -time.Minute && age <= ChallengeTTL
}

// Challenge reads the challenge out of the client data, to be checked with Valid.
func Challenge(clientData []byte) string {
	var cd struct{ Challenge string }
	_ = json.Unmarshal(clientData, &cd)
	return cd.Challenge
}

func checkClient(clientData []byte, typ, challenge, origin string) error {
	var cd struct {
		Type        string `json:"type"`
		Challenge   string `json:"challenge"`
		Origin      string `json:"origin"`
		CrossOrigin bool   `json:"crossOrigin"`
	}
	if err := json.Unmarshal(clientData, &cd); err != nil {
		return errors.New("client data unreadable")
	}
	switch {
	case cd.Type != typ:
		return errors.New("wrong type of client data")
	case challenge == "" || subtle.ConstantTimeCompare([]byte(cd.Challenge), []byte(challenge)) != 1:
		return errors.New("wrong challenge")
	case cd.Origin != origin || cd.CrossOrigin:
		return errors.New("wrong origin")
	}
	return nil
}

// checkAuth checks the head of the authenticator data: right host, user present and verified.
func checkAuth(authData []byte, rpID string) (flags byte, count uint32, err error) {
	if len(authData) < 37 {
		return 0, 0, errors.New("authenticator data too short")
	}
	want := sha256.Sum256([]byte(rpID))
	if !bytes.Equal(authData[:32], want[:]) {
		return 0, 0, errors.New("wrong relying party")
	}
	flags = authData[32]
	if flags&flagPresent == 0 || flags&flagVerified == 0 {
		return 0, 0, errors.New("user not verified")
	}
	return flags, binary.BigEndian.Uint32(authData[33:37]), nil
}

// parseKey reads a public key (DER) and accepts the two offered kinds.
func parseKey(der []byte) (crypto.PublicKey, error) {
	k, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return nil, err
	}
	switch p := k.(type) {
	case *ecdsa.PublicKey:
		if p.Curve == elliptic.P256() {
			return p, nil
		}
	case *rsa.PublicKey:
		if n := p.N.BitLen(); n >= 2048 && n <= 8192 {
			return p, nil
		}
	}
	return nil, errors.New("unsupported key")
}

// Registered is a new passkey.
type Registered struct {
	CredentialID string // base64url
	SignCount    uint32
}

// Register checks the answer of navigator.credentials.create.
func Register(clientData, authData, publicKey []byte, challenge, origin, rpID string) (Registered, error) {
	var r Registered
	if err := checkClient(clientData, "webauthn.create", challenge, origin); err != nil {
		return r, err
	}
	flags, count, err := checkAuth(authData, rpID)
	if err != nil {
		return r, err
	}
	// 16 bytes model of the authenticator, 2 bytes length, credential ID, key (COSE, not read)
	if flags&flagAttested == 0 || len(authData) < 55 {
		return r, errors.New("no credential in the authenticator data")
	}
	n := int(binary.BigEndian.Uint16(authData[53:55]))
	if n == 0 || n > 1023 || len(authData) < 55+n {
		return r, errors.New("bad credential ID")
	}
	if _, err := parseKey(publicKey); err != nil {
		return r, err
	}
	return Registered{CredentialID: enc.EncodeToString(authData[55 : 55+n]), SignCount: count}, nil
}

// Verify checks the answer of navigator.credentials.get against the stored public key and
// returns the signature counter (always 0 for passkeys synced between devices).
func Verify(clientData, authData, sig, publicKey []byte, challenge, origin, rpID string) (uint32, error) {
	if err := checkClient(clientData, "webauthn.get", challenge, origin); err != nil {
		return 0, err
	}
	_, count, err := checkAuth(authData, rpID)
	if err != nil {
		return 0, err
	}
	key, err := parseKey(publicKey)
	if err != nil {
		return 0, err
	}
	ch := sha256.Sum256(clientData)
	digest := sha256.Sum256(append(bytes.Clone(authData), ch[:]...))
	good := false
	switch k := key.(type) {
	case *ecdsa.PublicKey:
		good = ecdsa.VerifyASN1(k, digest[:], sig)
	case *rsa.PublicKey:
		good = rsa.VerifyPKCS1v15(k, crypto.SHA256, digest[:], sig) == nil
	}
	if !good {
		return 0, errors.New("signature does not match")
	}
	return count, nil
}
