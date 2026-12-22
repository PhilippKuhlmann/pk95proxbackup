package core

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"strings"
	"testing"
	"time"
)

// sealConfigV1 seals like versions up to 1.81 did.
func sealConfigV1(key, salt, plain []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	out := append([]byte(configMagic), salt...)
	out = append(out, nonce...)
	return gcm.Seal(out, nonce, plain, []byte(configMagic)), nil
}

// Archives of both formats open with the password; the binding of the new one is authenticated.
func TestConfigFormats(t *testing.T) {
	salt := bytes.Repeat([]byte{7}, 16)
	key, err := deriveConfigKey("Pferd-Batterie-Heftklammer", salt)
	if err != nil {
		t.Fatal(err)
	}
	old, _ := sealConfigV1(key, salt, []byte("alt"))
	if p, err := OpenConfig(old, "Pferd-Batterie-Heftklammer"); err != nil || string(p) != "alt" {
		t.Fatalf("old format: %q %v", p, err)
	}
	b := configBinding{Kind: "datastore", NS: SelfBackupNS, Group: "host/pk95proxbackup", Time: 1700000000}
	sealed, _ := sealConfig(key, salt, []byte("neu"), b)
	p, got, err := openConfig(sealed, "Pferd-Batterie-Heftklammer")
	if err != nil || string(p) != "neu" || got == nil || *got != b {
		t.Fatalf("new format: %q %+v %v", p, got, err)
	}
	// a binding changed in the header no longer opens
	forged := bytes.Replace(sealed, []byte("1700000000"), []byte("1800000000"), 1)
	if _, _, err := openConfig(forged, "Pferd-Batterie-Heftklammer"); err == nil {
		t.Fatal("changed binding accepted")
	}
	if err := checkStoredConfig(sealed, SelfBackupNS, 1700000000); err != nil {
		t.Fatal(err)
	}
	if err := checkStoredConfig(sealed, SelfBackupNS, 1700000001); err == nil {
		t.Fatal("archive of another snapshot accepted")
	}
	if err := checkStoredConfig(old, SelfBackupNS, 1700000000); err == nil {
		t.Fatal("old format in the new namespace accepted")
	}
	if err := checkStoredConfig(old, "", 1700000000); err != nil {
		t.Fatal(err)
	}
}

// An archive whose content is much older than the snapshot it was loaded from is refused.
func TestConfigOrigin(t *testing.T) {
	now := time.Now().Unix()
	data := []byte("archiv-" + time.Now().String())
	man := ConfigManifest{Created: now - 30*24*3600}
	if err := checkConfigOrigin(data, nil, man); err != nil {
		t.Fatalf("uploaded file: %v", err)
	}
	rememberConfigOrigin(data, configOrigin{NS: "", Time: now})
	err := checkConfigOrigin(data, nil, man)
	if err == nil || !strings.Contains(err.Error(), "passt nicht zu ihrem Zeitpunkt") || strings.Contains(err.Error(), "Passwort") {
		t.Fatalf("old content under a new time: %v", err)
	}
	if err := checkConfigOrigin(data, nil, ConfigManifest{Created: now - 60}); err != nil {
		t.Fatal(err)
	}
}
