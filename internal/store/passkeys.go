package store

import (
	"database/sql"
	"errors"
	"time"
)

// Passkey is a WebAuthn credential of an account.
type Passkey struct {
	ID           int64  `json:"id"`
	UserID       int64  `json:"-"`
	CredentialID string `json:"-"` // base64url
	Name         string `json:"name"`
	Origin       string `json:"origin"` // address it was made for, e.g. https://backup.example.org
	PublicKey    []byte `json:"-"`      // DER (PKIX)
	SignCount    uint32 `json:"-"`
	Created      int64  `json:"created"`
	LastUsed     int64  `json:"last_used"`
}

const passkeyCols = "id, user_id, credential_id, name, origin, public_key, sign_count, created_at, last_used"

func scanPasskey(row interface{ Scan(...any) error }) (Passkey, error) {
	var p Passkey
	err := row.Scan(&p.ID, &p.UserID, &p.CredentialID, &p.Name, &p.Origin, &p.PublicKey, &p.SignCount, &p.Created, &p.LastUsed)
	if errors.Is(err, sql.ErrNoRows) {
		return p, ErrNotFound
	}
	return p, err
}

// AddPasskey stores a new passkey.
func (s *Store) AddPasskey(p Passkey) (int64, error) {
	res, err := s.db.Exec("INSERT INTO passkeys (user_id, credential_id, name, origin, public_key, sign_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
		p.UserID, p.CredentialID, p.Name, p.Origin, p.PublicKey, p.SignCount, time.Now().Unix())
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// Passkeys lists the passkeys of an account, oldest first.
func (s *Store) Passkeys(userID int64) ([]Passkey, error) {
	rows, err := s.db.Query("SELECT "+passkeyCols+" FROM passkeys WHERE user_id = ? ORDER BY id", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Passkey{}
	for rows.Next() {
		p, err := scanPasskey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// PasskeyByCredential finds a passkey by the ID the browser sends.
func (s *Store) PasskeyByCredential(credentialID string) (Passkey, error) {
	return scanPasskey(s.db.QueryRow("SELECT "+passkeyCols+" FROM passkeys WHERE credential_id = ?", credentialID))
}

// HasPasskeys reports whether any account has a passkey (for the given address, if not empty).
func (s *Store) HasPasskeys(origin string) (bool, error) {
	var n int
	err := s.db.QueryRow("SELECT EXISTS (SELECT 1 FROM passkeys WHERE ? = '' OR origin = ?)", origin, origin).Scan(&n)
	return n != 0, err
}

// UsePasskey notes a sign-in. It returns false when the signature counter did not go up: the
// passkey was copied. Synced passkeys do not count (always 0).
func (s *Store) UsePasskey(id int64, count uint32) (bool, error) {
	res, err := s.db.Exec("UPDATE passkeys SET sign_count = ?, last_used = ? WHERE id = ? AND (sign_count < ? OR (sign_count = 0 AND ? = 0))",
		count, time.Now().Unix(), id, count, count)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

// DeletePasskey removes one passkey of an account.
func (s *Store) DeletePasskey(userID, id int64) error {
	res, err := s.db.Exec("DELETE FROM passkeys WHERE id = ? AND user_id = ?", id, userID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errors.Join(err, ErrNotFound)
	}
	return nil
}

// DeletePasskeys removes all passkeys of an account.
func (s *Store) DeletePasskeys(userID int64) error {
	_, err := s.db.Exec("DELETE FROM passkeys WHERE user_id = ?", userID)
	return err
}
