package api_test

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"strconv"
	"testing"
)

// softKey is an authenticator in software, for one address.
type softKey struct {
	key    *ecdsa.PrivateKey
	id     []byte
	user   []byte
	count  uint32
	origin string
	rp     string
}

func newSoftKey(id, origin, rp string) *softKey {
	k, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	return &softKey{key: k, id: []byte(id), origin: origin, rp: rp}
}

func (k *softKey) client(typ string, challenge any) []byte {
	b, _ := json.Marshal(map[string]any{"type": typ, "challenge": challenge, "origin": k.origin, "crossOrigin": false})
	return b
}

func (k *softKey) auth(flags byte) []byte {
	h := sha256.Sum256([]byte(k.rp))
	return binary.BigEndian.AppendUint32(append(h[:], flags), k.count)
}

func (k *softKey) create(name string, o map[string]any) map[string]any {
	k.user, _ = base64.StdEncoding.DecodeString(o["user_id"].(string))
	ad := append(k.auth(0x45), make([]byte, 16)...)
	ad = append(binary.BigEndian.AppendUint16(ad, uint16(len(k.id))), k.id...)
	der, _ := x509.MarshalPKIXPublicKey(k.key.Public())
	return map[string]any{"name": name, "client_data": k.client("webauthn.create", o["challenge"]), "auth_data": ad, "public_key": der}
}

func (k *softKey) get(o map[string]any) map[string]any {
	cd, ad := k.client("webauthn.get", o["challenge"]), k.auth(0x05)
	h := sha256.Sum256(cd)
	d := sha256.Sum256(append(append([]byte{}, ad...), h[:]...))
	sig, _ := ecdsa.SignASN1(rand.Reader, k.key, d[:])
	return map[string]any{"id": base64.RawURLEncoding.EncodeToString(k.id), "client_data": cd, "auth_data": ad, "signature": sig, "user_handle": k.user}
}

func TestPasskeyLogin(t *testing.T) {
	const origin = "https://backup.example.org"
	cl, c := setup(t)
	from := func(o string) map[string]string { return map[string]string{"Origin": o} }
	post := func(path string, body any) (int, map[string]any) {
		return cl.doWith("POST", path, body, true, from(origin))
	}
	if st, out := cl.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false); st != 200 {
		t.Fatalf("setup: %d %v", st, out)
	}
	if st, _ := post("/api/login/passkey/start", nil); st != 404 {
		t.Fatalf("login without any passkey: %d", st)
	}

	// A new passkey needs the password, a name and a host name.
	good := map[string]string{"name": "MacBook", "password": "0123456789"}
	if st, out := post("/api/account/passkeys/start", map[string]string{"name": "MacBook", "password": "falsch"}); st != 422 || out["fields"] == nil {
		t.Fatalf("wrong password: %d %v", st, out)
	}
	if st, _ := post("/api/account/passkeys/start", map[string]string{"password": "0123456789"}); st != 422 {
		t.Fatalf("no name: %d", st)
	}
	for _, o := range []string{"https://10.0.0.5", "http://backup.example.org", ""} {
		if st, _ := cl.doWith("POST", "/api/account/passkeys/start", good, true, from(o)); st != 400 {
			t.Fatalf("origin %q: %d", o, st)
		}
	}
	k := newSoftKey("cred-1", origin, "backup.example.org")
	st, opts := post("/api/account/passkeys/start", good)
	if st != 200 || opts["rp_id"] != "backup.example.org" {
		t.Fatalf("start: %d %v", st, opts)
	}
	if st, out := post("/api/account/passkeys", k.create("MacBook", opts)); st != 200 {
		t.Fatalf("add: %d %v", st, out)
	}
	if st, _ := post("/api/account/passkeys", k.create("MacBook", opts)); st != 400 {
		t.Fatalf("challenge used twice for a passkey: %d", st)
	}
	_, out := cl.do("GET", "/api/account/passkeys", nil, false)
	list := out["passkeys"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["origin"] != origin {
		t.Fatalf("list: %v", out)
	}
	id := strconv.Itoa(int(list[0].(map[string]any)["id"].(float64)))
	if _, opts := post("/api/account/passkeys/start", good); len(opts["exclude"].([]any)) != 1 {
		t.Fatalf("exclude: %v", opts)
	} else if st, _ := post("/api/login/passkey", k.get(opts)); st != 401 {
		t.Fatalf("login with the challenge of a registration: %d", st)
	}

	// Sign-in: each answer counts once.
	cl.do("POST", "/api/logout", nil, false)
	if _, out := cl.do("GET", "/api/session", nil, false); out["passkeys"] != true || out["user"] != nil {
		t.Fatalf("session: %v", out)
	}
	start := func() map[string]any {
		st, out := post("/api/login/passkey/start", nil)
		if st != 200 {
			t.Fatalf("login start: %d %v", st, out)
		}
		return out
	}
	k.count = 1
	answer := k.get(start())
	if st, out := post("/api/login/passkey", answer); st != 200 || out["user"] != "admin" || out["role"] != "admin" {
		t.Fatalf("login: %d %v", st, out)
	}
	if st, _ := cl.do("GET", "/api/overview", nil, false); st != 200 {
		t.Fatalf("overview: %d", st)
	}
	cl.do("POST", "/api/logout", nil, false)
	refused := func(what string, body map[string]any) {
		t.Helper()
		if st, out := post("/api/login/passkey", body); st != 401 || out["user"] != nil {
			t.Fatalf("%s: %d %v", what, st, out)
		}
		if st, _ := cl.do("GET", "/api/overview", nil, false); st != 401 {
			t.Fatalf("%s opened a session", what)
		}
	}
	refused("replayed answer", answer)
	refused("counter not gone up", k.get(start()))
	k.count = 2
	other := *k
	other.user = []byte{0, 0, 0, 0, 0, 0, 0, 99}
	refused("other account", other.get(start()))
	thief := newSoftKey("cred-1", origin, "backup.example.org")
	thief.user, thief.count = k.user, 9
	refused("other key", thief.get(start()))
	stranger := newSoftKey("cred-2", origin, "backup.example.org")
	stranger.user = k.user
	refused("unknown passkey", stranger.get(start()))
	if st, _ := cl.doWith("POST", "/api/login/passkey/start", nil, false, from("https://other.example.org")); st != 404 {
		t.Fatalf("other address: %d", st)
	}
	if st, _ := post("/api/login/passkey", k.get(start())); st != 200 {
		t.Fatalf("login after refusals: %d", st)
	}

	// Removing ends it.
	if st, _ := cl.do("DELETE", "/api/account/passkeys/"+id, nil, false); st != 403 {
		t.Fatalf("delete without header: %d", st)
	}
	if st, _ := cl.do("DELETE", "/api/account/passkeys/999", nil, true); st != 404 {
		t.Fatalf("delete unknown: %d", st)
	}
	open := start()
	if st, _ := cl.do("DELETE", "/api/account/passkeys/"+id, nil, true); st != 200 {
		t.Fatalf("delete: %d", st)
	}
	cl.do("POST", "/api/logout", nil, false)
	k.count = 3
	refused("removed passkey", k.get(open))
	if has, _ := c.St.HasPasskeys(""); has {
		t.Fatal("passkey still stored")
	}
}

// Passkeys belong to one account: others cannot remove them, an administrator can, and they go
// with the account. They stand in for the code of the authenticator app.
func TestPasskeysPerAccount(t *testing.T) {
	const origin = "https://backup.example.org"
	admin, c := setup(t)
	h := map[string]string{"Origin": origin}
	admin.do("POST", "/api/setup", map[string]string{"code": "ABCD-EFGH", "username": "admin", "password": "0123456789"}, false)
	_, out := admin.do("POST", "/api/users", map[string]any{"username": "leser", "password": "0123456789", "role": "viewer"}, true)
	uid := int64(out["id"].(float64))
	add := func(cred string) *softKey {
		t.Helper()
		admin.do("POST", "/api/logout", nil, false)
		if st, _ := admin.do("POST", "/api/login", map[string]string{"username": "leser", "password": "0123456789"}, false); st != 200 {
			t.Fatalf("login: %d", st)
		}
		k := newSoftKey(cred, origin, "backup.example.org")
		_, o := admin.doWith("POST", "/api/account/passkeys/start", map[string]string{"name": "x", "password": "0123456789"}, true, h)
		if st, out := admin.doWith("POST", "/api/account/passkeys", k.create("x", o), true, h); st != 200 {
			t.Fatalf("viewer adds a passkey: %d %v", st, out)
		}
		admin.do("POST", "/api/logout", nil, false)
		return k
	}
	k := add("leser-1")
	// Authenticator app switched on: the passkey alone still opens the session.
	if err := c.St.SetSetting("totp:"+strconv.FormatInt(uid, 10), map[string]any{"enabled": true, "secret": "JBSWY3DPEHPK3PXP"}); err != nil {
		t.Fatal(err)
	}
	_, o := admin.do("POST", "/api/login/passkey/start", nil, false)
	if o["challenge"] != nil {
		t.Fatal("challenge without origin")
	}
	_, o = admin.doWith("POST", "/api/login/passkey/start", nil, false, h)
	if st, out := admin.doWith("POST", "/api/login/passkey", k.get(o), false, h); st != 200 || out["user"] != "leser" || out["role"] != "viewer" {
		t.Fatalf("passkey with two-factor on: %d %v", st, out)
	}
	path := "/api/users/" + strconv.FormatInt(uid, 10)
	if st, _ := admin.do("DELETE", path+"/passkeys", nil, true); st != 403 {
		t.Fatalf("viewer removes passkeys: %d", st)
	}
	list, _ := c.St.Passkeys(uid)
	admin.do("POST", "/api/logout", nil, false)
	admin.do("POST", "/api/login", map[string]string{"username": "admin", "password": "0123456789"}, false)
	if st, _ := admin.do("DELETE", "/api/account/passkeys/"+strconv.FormatInt(list[0].ID, 10), nil, true); st != 404 {
		t.Fatalf("passkey of another account removed as own: %d", st)
	}
	if st, _ := admin.do("DELETE", path+"/passkeys", nil, true); st != 200 {
		t.Fatalf("admin removes passkeys: %d", st)
	}
	if list, _ := c.St.Passkeys(uid); len(list) != 0 {
		t.Fatalf("left: %v", list)
	}
	_ = c.St.DeleteSetting("totp:" + strconv.FormatInt(uid, 10))
	add("leser-2")
	admin.do("POST", "/api/login", map[string]string{"username": "admin", "password": "0123456789"}, false)
	if st, _ := admin.do("DELETE", path, nil, true); st != 200 {
		t.Fatalf("delete account: %d", st)
	}
	if has, _ := c.St.HasPasskeys(""); has {
		t.Fatal("passkeys outlive the account")
	}
}
