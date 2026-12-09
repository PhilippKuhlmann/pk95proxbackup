package passkey

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/json"
	"testing"
	"time"
)

const testOrigin, testRP = "https://backup.example.org", "backup.example.org"

func clientData(typ, challenge, origin string, cross bool) []byte {
	b, _ := json.Marshal(map[string]any{"type": typ, "challenge": challenge, "origin": origin, "crossOrigin": cross})
	return b
}

func authData(rp string, flags byte, count byte) []byte {
	h := sha256.Sum256([]byte(rp))
	return append(h[:], flags, 0, 0, 0, count)
}

func TestOrigin(t *testing.T) {
	for in, want := range map[string]error{
		"https://backup.example.org": nil, "https://Backup.Example.org:8443": nil, "http://localhost:18097": nil,
		"http://backup.example.org": ErrInsecure, "https://10.0.0.1": ErrIPAddress, "https://[fe80::1]:443": ErrIPAddress,
		"": ErrNoOrigin, "null": ErrNoOrigin, "https://a@b.example": ErrNoOrigin, "https://b.example/x": ErrNoOrigin,
	} {
		if _, _, err := Origin(in); err != want {
			t.Errorf("%q: %v, want %v", in, err, want)
		}
	}
	if o, rp, _ := Origin("https://Backup.Example.org:8443"); o != "https://backup.example.org:8443" || rp != "backup.example.org" {
		t.Errorf("normal form: %q %q", o, rp)
	}
}

func TestChallenge(t *testing.T) {
	c, now := NewChallenger(), time.Now()
	ch := c.New("login x", now)
	if !c.Valid(ch, "login x", now.Add(4*time.Minute)) {
		t.Error("own challenge refused")
	}
	if c.Valid(ch, "register 1 x", now) || c.Valid(ch, "login x", now.Add(6*time.Minute)) || NewChallenger().Valid(ch, "login x", now) || c.Valid("", "login x", now) {
		t.Error("foreign, old or empty challenge accepted")
	}
}

func TestVerify(t *testing.T) {
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	rs, _ := rsa.GenerateKey(rand.Reader, 2048)
	for name, key := range map[string]crypto.Signer{"ES256": ec, "RS256": rs} {
		t.Run(name, func(t *testing.T) {
			der, _ := x509.MarshalPKIXPublicKey(key.Public())
			check := func(cd, ad []byte, spoil bool) error {
				h := sha256.Sum256(cd)
				d := sha256.Sum256(append(append([]byte{}, ad...), h[:]...))
				sig, err := key.Sign(rand.Reader, d[:], crypto.SHA256)
				if err != nil {
					t.Fatal(err)
				}
				if spoil {
					ad = append([]byte{}, ad...)
					ad[36]++ // counter changed after signing
				}
				_, err = Verify(cd, ad, sig, der, "abc", testOrigin, testRP)
				return err
			}
			good := clientData("webauthn.get", "abc", testOrigin, false)
			if err := check(good, authData(testRP, 5, 1), false); err != nil {
				t.Fatalf("good sign-in refused: %v", err)
			}
			for what, err := range map[string]error{
				"changed data":      check(good, authData(testRP, 5, 1), true),
				"user not verified": check(good, authData(testRP, 1, 1), false),
				"other host":        check(good, authData("evil.example", 5, 1), false),
				"short data":        check(good, []byte{1, 2}, false),
				"registration":      check(clientData("webauthn.create", "abc", testOrigin, false), authData(testRP, 5, 1), false),
				"other challenge":   check(clientData("webauthn.get", "abd", testOrigin, false), authData(testRP, 5, 1), false),
				"other origin":      check(clientData("webauthn.get", "abc", testOrigin+":8007", false), authData(testRP, 5, 1), false),
				"in a foreign page": check(clientData("webauthn.get", "abc", testOrigin, true), authData(testRP, 5, 1), false),
			} {
				if err == nil {
					t.Errorf("%s accepted", what)
				}
			}
		})
	}
}

func TestRegisterRefusesBadData(t *testing.T) {
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	der, _ := x509.MarshalPKIXPublicKey(ec.Public())
	p384, _ := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	der384, _ := x509.MarshalPKIXPublicKey(p384.Public())
	cd := clientData("webauthn.create", "abc", testOrigin, false)
	ad := append(authData(testRP, 0x45, 0), make([]byte, 16)...)
	full := append(append([]byte{}, ad...), 0, 3, 'k', 'e', 'y')
	if r, err := Register(cd, full, der, "abc", testOrigin, testRP); err != nil || r.CredentialID != "a2V5" {
		t.Fatalf("good registration: %+v %v", r, err)
	}
	for what, f := range map[string]func() error{
		"no credential":  func() error { _, err := Register(cd, ad, der, "abc", testOrigin, testRP); return err },
		"cut credential": func() error { _, err := Register(cd, full[:57], der, "abc", testOrigin, testRP); return err },
		"other curve":    func() error { _, err := Register(cd, full, der384, "abc", testOrigin, testRP); return err },
		"no key":         func() error { _, err := Register(cd, full, nil, "abc", testOrigin, testRP); return err },
	} {
		if f() == nil {
			t.Errorf("%s accepted", what)
		}
	}
}
