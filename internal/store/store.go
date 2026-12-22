// Package store keeps the appliance state in SQLite: configuration objects as JSON documents,
// users and sessions, and the event log.
package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	_ "modernc.org/sqlite"
)

const dsnOptions = "_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)" +
	"&_pragma=synchronous(NORMAL)&_txlock=immediate"

var migrations = []string{
	`
CREATE TABLE settings (
	key   TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
CREATE TABLE objects (
	kind       TEXT    NOT NULL,
	id         TEXT    NOT NULL,
	data       TEXT    NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (kind, id)
);
CREATE TABLE users (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
	password_hash TEXT    NOT NULL,
	created_at    INTEGER NOT NULL
);
CREATE TABLE sessions (
	token_hash TEXT    PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
);
CREATE TABLE events (
	id       INTEGER PRIMARY KEY AUTOINCREMENT,
	ts       INTEGER NOT NULL,
	severity TEXT    NOT NULL,
	source   TEXT    NOT NULL,
	title    TEXT    NOT NULL,
	body     TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX events_ts ON events (ts);
`,
	// 2: structured details of events (JSON: guests, facts, log excerpt).
	`ALTER TABLE events ADD COLUMN details TEXT NOT NULL DEFAULT '';`,
	// 3: roles (existing accounts stay admins), two-factor duty, audit log.
	`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE users ADD COLUMN totp_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_login INTEGER NOT NULL DEFAULT 0;
CREATE TABLE audit (
	id     INTEGER PRIMARY KEY AUTOINCREMENT,
	ts     INTEGER NOT NULL,
	user   TEXT    NOT NULL,
	ip     TEXT    NOT NULL,
	action TEXT    NOT NULL,
	target TEXT    NOT NULL DEFAULT '',
	status INTEGER NOT NULL
);
CREATE INDEX audit_ts ON audit (ts);`,
	// 4: passkeys (WebAuthn).
	`CREATE TABLE passkeys (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	credential_id TEXT    NOT NULL UNIQUE,
	name          TEXT    NOT NULL,
	origin        TEXT    NOT NULL,
	public_key    BLOB    NOT NULL,
	sign_count    INTEGER NOT NULL DEFAULT 0,
	created_at    INTEGER NOT NULL,
	last_used     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX passkeys_user ON passkeys (user_id);`,
	// 5: invitations (accounts whose owner still has to choose a password).
	`CREATE TABLE invites (
	user_id    INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	token_hash TEXT    NOT NULL UNIQUE,
	email      TEXT    NOT NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
);`,
	// 6: last use of a session (sign-out after inactivity).
	`ALTER TABLE sessions ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
UPDATE sessions SET last_seen = created_at;`,
}

// ErrNotFound is returned when an object does not exist.
var ErrNotFound = errors.New("nicht gefunden")

// Store wraps the database.
type Store struct{ db *sql.DB }

// Open opens (and migrates) the database file.
func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?"+dsnOptions)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

// Close closes the database.
func (s *Store) Close() error { return s.db.Close() }

func (s *Store) migrate() error {
	var v int
	if err := s.db.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	for i := v; i < len(migrations); i++ {
		tx, err := s.db.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(migrations[i]); err != nil {
			tx.Rollback()
			return fmt.Errorf("migration %d: %w", i+1, err)
		}
		if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", i+1)); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

// ---- settings ----

// GetSetting decodes the JSON value of key into v. Missing keys leave v unchanged.
func (s *Store) GetSetting(key string, v any) error {
	var raw string
	err := s.db.QueryRow("SELECT value FROM settings WHERE key = ?", key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(raw), v)
}

// SetSetting stores v as JSON under key.
func (s *Store) SetSetting(key string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = s.db.Exec("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, string(b))
	return err
}

// DeleteSetting removes key.
func (s *Store) DeleteSetting(key string) error {
	_, err := s.db.Exec("DELETE FROM settings WHERE key = ?", key)
	return err
}

// DeleteSettingsPrefix removes all keys that start with prefix (e.g. "plan:<id>:").
func (s *Store) DeleteSettingsPrefix(prefix string) error {
	if prefix == "" {
		return nil
	}
	_, err := s.db.Exec("DELETE FROM settings WHERE substr(key, 1, ?) = ?", len(prefix), prefix)
	return err
}

// ---- objects ----

// Put inserts or replaces an object.
func (s *Store) Put(kind, id string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	now := time.Now().UnixNano()
	_, err = s.db.Exec(`INSERT INTO objects (kind, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`, kind, id, string(b), now, now)
	return err
}

// Get loads one object.
func (s *Store) Get(kind, id string, v any) error {
	var raw string
	err := s.db.QueryRow("SELECT data FROM objects WHERE kind = ? AND id = ?", kind, id).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(raw), v)
}

// Delete removes one object.
func (s *Store) Delete(kind, id string) error {
	_, err := s.db.Exec("DELETE FROM objects WHERE kind = ? AND id = ?", kind, id)
	return err
}

// List loads all objects of a kind in creation order.
func List[T any](s *Store, kind string) ([]T, error) {
	rows, err := s.db.Query("SELECT data FROM objects WHERE kind = ? ORDER BY created_at, id", kind)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []T{}
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var v T
		if err := json.Unmarshal([]byte(raw), &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// ---- users and sessions ----

// User is an account of the web UI.
type User struct {
	ID           int64  `json:"id"`
	Username     string `json:"username"`
	Hash         string `json:"-"`    // empty: invited, no password yet
	Role         string `json:"role"` // admin, operator, viewer
	TOTPRequired bool   `json:"totp_required"`
	LastLogin    int64  `json:"last_login"`
	Created      int64  `json:"created"`
}

const userCols = "id, username, password_hash, role, totp_required, last_login, created_at"

func scanUser(row interface{ Scan(...any) error }) (User, error) {
	var u User
	var req int
	err := row.Scan(&u.ID, &u.Username, &u.Hash, &u.Role, &req, &u.LastLogin, &u.Created)
	u.TOTPRequired = req != 0
	if errors.Is(err, sql.ErrNoRows) {
		return u, ErrNotFound
	}
	return u, err
}

// UserCount returns the number of accounts.
func (s *Store) UserCount() (int, error) {
	var n int
	err := s.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&n)
	return n, err
}

// CreateUser adds an administrator (the first account).
func (s *Store) CreateUser(username, hash string) (int64, error) {
	return s.CreateUserRole(username, hash, "admin", false)
}

// CreateUserRole adds an account with a role.
func (s *Store) CreateUserRole(username, hash, role string, totpRequired bool) (int64, error) {
	res, err := s.db.Exec("INSERT INTO users (username, password_hash, role, totp_required, created_at) VALUES (?, ?, ?, ?, ?)",
		username, hash, role, boolInt(totpRequired), time.Now().Unix())
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

// UserByName finds an account by name.
func (s *Store) UserByName(username string) (User, error) {
	return scanUser(s.db.QueryRow("SELECT "+userCols+" FROM users WHERE username = ?", username))
}

// UserByID finds an account by id.
func (s *Store) UserByID(id int64) (User, error) {
	return scanUser(s.db.QueryRow("SELECT "+userCols+" FROM users WHERE id = ?", id))
}

// Users lists all accounts.
func (s *Store) Users() ([]User, error) {
	rows, err := s.db.Query("SELECT " + userCols + " FROM users ORDER BY username COLLATE NOCASE")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// SetUserRole changes role and two-factor duty of an account.
func (s *Store) SetUserRole(id int64, role string, totpRequired bool) error {
	_, err := s.db.Exec("UPDATE users SET role = ?, totp_required = ? WHERE id = ?", role, boolInt(totpRequired), id)
	return err
}

// DeleteUser removes an account (its sessions and passkeys go with it).
func (s *Store) DeleteUser(id int64) error {
	return s.tx(func(tx *sql.Tx) error {
		for _, q := range []string{"DELETE FROM sessions WHERE user_id = ?", "DELETE FROM passkeys WHERE user_id = ?",
			"DELETE FROM invites WHERE user_id = ?", "DELETE FROM users WHERE id = ?"} {
			if _, err := tx.Exec(q, id); err != nil {
				return err
			}
		}
		return nil
	})
}

// tx runs fn in one transaction: all of its changes are made, or none.
func (s *Store) tx(fn func(*sql.Tx) error) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

// NoteLogin records the time of a sign-in.
func (s *Store) NoteLogin(id int64) error {
	_, err := s.db.Exec("UPDATE users SET last_login = ? WHERE id = ?", time.Now().Unix(), id)
	return err
}

// EndSessions ends all sessions of a user.
func (s *Store) EndSessions(userID int64) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE user_id = ?", userID)
	return err
}

// ---- audit log ----

// AuditEntry is one action somebody took in the web UI.
type AuditEntry struct {
	TS     int64  `json:"ts"`
	User   string `json:"user"`
	IP     string `json:"ip"`
	Action string `json:"action"`
	Target string `json:"target"`
	Status int    `json:"status"`
}

// AddAudit records an action.
func (s *Store) AddAudit(e AuditEntry) error {
	_, err := s.db.Exec("INSERT INTO audit (ts, user, ip, action, target, status) VALUES (?, ?, ?, ?, ?, ?)", e.TS, e.User, e.IP, e.Action, e.Target, e.Status)
	return err
}

// Audit returns the newest entries, optionally of one user.
func (s *Store) Audit(user string, limit int) ([]AuditEntry, error) {
	q, args := "SELECT ts, user, ip, action, target, status FROM audit", []any{}
	if user != "" {
		q += " WHERE user = ?"
		args = append(args, user)
	}
	q += " ORDER BY id DESC LIMIT ?"
	args = append(args, limit)
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AuditEntry{}
	for rows.Next() {
		var e AuditEntry
		if err := rows.Scan(&e.TS, &e.User, &e.IP, &e.Action, &e.Target, &e.Status); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// PruneAudit removes entries older than d.
func (s *Store) PruneAudit(d time.Duration) error {
	_, err := s.db.Exec("DELETE FROM audit WHERE ts < ?", time.Now().Add(-d).Unix())
	return err
}

// SetPassword replaces the password hash and ends all other sessions of the user. An open
// invitation ends with it: its link must not change the password again.
func (s *Store) SetPassword(userID int64, hash, keepToken string) error {
	// One transaction: a new password without the old sessions ended would leave an
	// intruder signed in.
	return s.tx(func(tx *sql.Tx) error {
		if _, err := tx.Exec("UPDATE users SET password_hash = ? WHERE id = ?", hash, userID); err != nil {
			return err
		}
		if _, err := tx.Exec("DELETE FROM invites WHERE user_id = ?", userID); err != nil {
			return err
		}
		_, err := tx.Exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", userID, hashToken(keepToken))
		return err
	})
}

// EndOtherSessions ends all sessions of the user except the one with keepToken.
func (s *Store) EndOtherSessions(userID int64, keepToken string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", userID, hashToken(keepToken))
	return err
}

func hashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

// CreateSession stores a new session token.
func (s *Store) CreateSession(token string, userID int64, ttl time.Duration) error {
	now := time.Now()
	_, err := s.db.Exec("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?)",
		hashToken(token), userID, now.Unix(), now.Add(ttl).Unix(), now.Unix())
	return err
}

// SessionLimits ends a session after Idle without use and at the latest Max after sign-in
// (0: no limit of that kind).
type SessionLimits struct{ Idle, Max time.Duration }

// Session is a valid session: its user and how long it still lasts.
type Session struct {
	User User
	// Left is the time until the session ends unless it is used, IdleLeft the part of it the
	// next use renews; both in seconds.
	Left, IdleLeft int64
	// Max is set when Left is bound by the maximum duration, not by inactivity.
	Max bool
}

// SessionUser returns the user of a valid session.
func (s *Store) SessionUser(token string, lim SessionLimits) (User, error) {
	ss, err := s.Session(token, lim)
	return ss.User, err
}

// Session returns a valid session; an expired one is removed.
func (s *Store) Session(token string, lim SessionLimits) (Session, error) {
	var id, created, expires, seen int64
	err := s.db.QueryRow("SELECT user_id, created_at, expires_at, last_seen FROM sessions WHERE token_hash = ?", hashToken(token)).Scan(&id, &created, &expires, &seen)
	if errors.Is(err, sql.ErrNoRows) {
		return Session{}, ErrNotFound
	}
	if err != nil {
		return Session{}, err
	}
	now := time.Now().Unix()
	maxEnd := expires
	if lim.Max > 0 {
		maxEnd = min(maxEnd, created+int64(lim.Max.Seconds()))
	}
	end := maxEnd
	idleEnd := int64(0)
	if lim.Idle > 0 {
		idleEnd = max(seen, created) + int64(lim.Idle.Seconds())
		end = min(end, idleEnd)
	}
	if end <= now {
		_ = s.DeleteSession(token)
		return Session{}, ErrNotFound
	}
	u, err := s.UserByID(id)
	if err != nil {
		return Session{}, err
	}
	ss := Session{User: u, Left: end - now, Max: end == maxEnd}
	if idleEnd > 0 {
		ss.IdleLeft = idleEnd - now
	}
	return ss, nil
}

// TouchSession notes that the session was used (at most every 15 seconds a write). Only a
// session that is still valid under lim is renewed: an ended session must never come back.
// Callers check the session (Session, SessionUser) first and touch it afterwards, never the
// other way round.
func (s *Store) TouchSession(token string, lim SessionLimits) error {
	now := time.Now().Unix()
	q := "UPDATE sessions SET last_seen = ? WHERE token_hash = ? AND last_seen < ? AND expires_at > ?"
	args := []any{now, hashToken(token), now - 15, now}
	if lim.Max > 0 {
		q += " AND created_at > ?"
		args = append(args, now-int64(lim.Max.Seconds()))
	}
	if lim.Idle > 0 {
		q += " AND max(last_seen, created_at) > ?"
		args = append(args, now-int64(lim.Idle.Seconds()))
	}
	_, err := s.db.Exec(q, args...)
	return err
}

// DeleteSession ends a session.
func (s *Store) DeleteSession(token string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE token_hash = ?", hashToken(token))
	return err
}

// ClearSessions ends every session (after restoring a config backup: sessions ended since
// the backup was made must not come back).
func (s *Store) ClearSessions() error {
	_, err := s.db.Exec("DELETE FROM sessions")
	return err
}

// PruneSessions removes expired sessions.
func (s *Store) PruneSessions() error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE expires_at <= ?", time.Now().Unix())
	return err
}

// ---- events ----

// Event is an entry of the event log.
type Event struct {
	ID       int64           `json:"id"`
	TS       int64           `json:"ts"`
	Severity string          `json:"severity"` // info, warning, critical
	Source   string          `json:"source"`
	Title    string          `json:"title"`
	Body     string          `json:"body"`
	Details  json.RawMessage `json:"details,omitempty"`
}

// AddEvent appends to the event log.
func (s *Store) AddEvent(e Event) (Event, error) {
	if e.TS == 0 {
		e.TS = time.Now().Unix()
	}
	res, err := s.db.Exec("INSERT INTO events (ts, severity, source, title, body, details) VALUES (?, ?, ?, ?, ?, ?)", e.TS, e.Severity, e.Source, e.Title, e.Body, string(e.Details))
	if err != nil {
		return e, err
	}
	e.ID, _ = res.LastInsertId()
	return e, nil
}

// Events lists the newest events, optionally only from a minimum severity, before an id (paging).
func (s *Store) Events(ctx context.Context, minSeverity string, before int64, limit int) ([]Event, error) {
	q := "SELECT id, ts, severity, source, title, body, details FROM events WHERE 1=1"
	args := []any{}
	switch minSeverity {
	case "warning":
		q += " AND severity IN ('warning','critical')"
	case "critical":
		q += " AND severity = 'critical'"
	}
	if before > 0 {
		q += " AND id < ?"
		args = append(args, before)
	}
	q += " ORDER BY id DESC LIMIT ?"
	args = append(args, limit)
	rows, err := s.db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Event{}
	for rows.Next() {
		var e Event
		var details string
		if err := rows.Scan(&e.ID, &e.TS, &e.Severity, &e.Source, &e.Title, &e.Body, &details); err != nil {
			return nil, err
		}
		if details != "" {
			e.Details = json.RawMessage(details)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

// PruneEvents keeps the event log at the given age.
func (s *Store) PruneEvents(maxAge time.Duration) error {
	_, err := s.db.Exec("DELETE FROM events WHERE ts < ?", time.Now().Add(-maxAge).Unix())
	return err
}

// Backup writes a consistent copy of the database to path (which must not exist).
func (s *Store) Backup(path string) error {
	_, err := s.db.Exec("VACUUM INTO ?", path)
	return err
}

// EventsBetween returns the events from..to (unix seconds, to exclusive), oldest first.
func (s *Store) EventsBetween(ctx context.Context, from, to int64) ([]Event, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id, ts, severity, source, title, body, details FROM events WHERE ts >= ? AND ts < ? ORDER BY ts, id", from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Event{}
	for rows.Next() {
		var e Event
		var details string
		if err := rows.Scan(&e.ID, &e.TS, &e.Severity, &e.Source, &e.Title, &e.Body, &details); err != nil {
			return nil, err
		}
		if details != "" {
			e.Details = json.RawMessage(details)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}
