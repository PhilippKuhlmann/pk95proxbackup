package store

import (
	"database/sql"
	"errors"
	"time"
)

// Invite is an open invitation: the account exists but has no password until its owner chooses
// one with the link from the mail. Only a hash of the link's token is stored.
type Invite struct {
	UserID  int64  `json:"-"`
	Email   string `json:"email"`
	Created int64  `json:"created"`
	Expires int64  `json:"expires"`
}

// Expired reports whether the link has run out.
func (i Invite) Expired() bool { return time.Now().Unix() >= i.Expires }

const inviteCols = "user_id, email, created_at, expires_at"

func scanInvite(row interface{ Scan(...any) error }) (Invite, error) {
	var i Invite
	err := row.Scan(&i.UserID, &i.Email, &i.Created, &i.Expires)
	if errors.Is(err, sql.ErrNoRows) {
		return i, ErrNotFound
	}
	return i, err
}

// SetInvite stores the invitation of an account; an earlier link stops working. ErrNotFound: the
// account is gone or has a password by now.
func (s *Store) SetInvite(userID int64, token, email string, ttl time.Duration) error {
	now := time.Now()
	res, err := s.db.Exec(`INSERT INTO invites (user_id, token_hash, email, created_at, expires_at)
		SELECT id, ?, ?, ?, ? FROM users WHERE id = ? AND password_hash = ''
		ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, email = excluded.email, created_at = excluded.created_at, expires_at = excluded.expires_at`,
		hashToken(token), email, now.Unix(), now.Add(ttl).Unix(), userID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err == nil && n == 0 {
		return ErrNotFound
	}
	return nil
}

// InviteByToken finds an open invitation, also an expired one.
func (s *Store) InviteByToken(token string) (Invite, error) {
	return scanInvite(s.db.QueryRow("SELECT "+inviteCols+" FROM invites WHERE token_hash = ?", hashToken(token)))
}

// Invites returns the open invitations by account.
func (s *Store) Invites() (map[int64]Invite, error) {
	rows, err := s.db.Query("SELECT " + inviteCols + " FROM invites")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]Invite{}
	for rows.Next() {
		i, err := scanInvite(rows)
		if err != nil {
			return nil, err
		}
		out[i.UserID] = i
	}
	return out, rows.Err()
}

// AcceptInvite uses up a valid invitation and sets the password of its account in one step, so a
// link works only once. ErrNotFound: unknown, used or expired.
func (s *Store) AcceptInvite(token, hash string) (int64, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var id int64
	err = tx.QueryRow("DELETE FROM invites WHERE token_hash = ? AND expires_at > ? RETURNING user_id", hashToken(token), time.Now().Unix()).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec("UPDATE users SET password_hash = ? WHERE id = ?", hash, id); err != nil {
		return 0, err
	}
	return id, tx.Commit()
}
