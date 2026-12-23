// Package clientkey is the crypto-shredding mechanism ADR-0027 asks for
// (docs/adr/0027-erasure-redacts-in-place-and-shreds-the-key.md): one
// random 256-bit key per Client, used to seal the personal data that
// would otherwise sit in plaintext inside `activity`, an append-only
// table erasure is forbidden to UPDATE or DELETE.
//
// Erasure destroys the key rather than the rows. What survives is the
// shape of the history -- that something happened, when, and who did it,
// all of which live in plaintext columns; what does not survive is the
// diff, which is the only part that ever held her name, address or date
// of birth.
//
// The package knows nothing about what it seals. It takes bytes and
// returns bytes, so `activity` stays ignorant of Clients and `client`
// stays ignorant of ciphers.
package clientkey

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"

	"doula-cloud/api/internal/sealedread"
)

// keyLength is AES-256's key size, restated here because
// client_data_keys carries the same number as a CHECK constraint and the
// two must not drift.
const keyLength = 32

// sealedVersion is the "v" every Sealed carries. It exists so a later
// change of cipher can be told apart from this one on read, without
// having to guess from the ciphertext's shape.
const sealedVersion = 1

// ErrNoKey is what Open reports when the Client's key row is gone --
// the ordinary post-erasure state, not a failure. A reader that gets
// this renders the entry as unreadable rather than failing the request:
// the row is still a true record that something happened.
var ErrNoKey = errors.New("clientkey: no key for that client")

// Sealed is the on-disk shape of an encrypted diff: still valid jsonb,
// so activity.diff stays one jsonb column with no schema change, and
// self-describing enough that a person reading the table by hand can see
// what they are looking at.
type Sealed struct {
	Version int    `json:"v"`
	Enc     string `json:"enc"`
}

// IsSealed reports whether raw is a Sealed envelope rather than a
// plaintext diff. The read path needs this because rows written before
// #394 are plaintext and stay that way -- activity is append-only, so
// there is no migration that could have converted them.
func IsSealed(raw jsontext.Value) bool {
	var s Sealed
	if err := json.Unmarshal(raw, &s); err != nil {
		return false
	}
	return s.Version == sealedVersion && s.Enc != ""
}

// Ensure makes clientID's key if she has none, and is a no-op if she
// already has one. Called in the same transaction that inserts the
// Client, so a Client and her key either both exist or neither does --
// and again at every write site that seals, so a Client who predates
// #394 gets one the first time something is written about her.
//
// It will not remake a key for an erased Client. That is the one case
// where "she has no key" is a decision rather than an omission, and
// quietly undoing it would make everything written after the erasure
// readable again -- so the INSERT selects through clients and finds
// nothing for a record in either erased standing (clients.standing,
// 00171). A merged record that is not erased still gets one: the merge
// seals its 'absorbed' entry under the tombstone's own key. A caller that
// seals afterwards gets ErrNoKey, which is the correct refusal.
func Ensure(ctx context.Context, tx *sql.Tx, practiceID, clientID string) error {
	key := make([]byte, keyLength)
	if _, err := rand.Read(key); err != nil {
		// coverage:ignore reason: crypto/rand.Read never fails on a supported platform, not exercised by unit tests
		return fmt.Errorf("clientkey: generate key: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO client_data_keys (client_id, practice_id, key)
		 SELECT $1, $2, $3 FROM clients WHERE id = $1 AND standing IN ('live', 'merged')
		 ON CONFLICT (client_id) DO NOTHING`,
		clientID, practiceID, key,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("clientkey: ensure key: %w", err)
	}
	return nil
}

// Destroy deletes clientID's key. This is the erasure -- after it, every
// diff sealed under that key is permanently unreadable, and not one row
// of activity was touched to make it so. Reports no error when there is
// no key to destroy, so a retry is a no-op rather than a failure.
func Destroy(ctx context.Context, tx *sql.Tx, clientID string) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM client_data_keys WHERE client_id = $1`, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("clientkey: destroy key: %w", err)
	}
	return nil
}

// Seal encrypts plaintext under clientID's key and returns the jsonb
// envelope to store. Reports ErrNoKey if the Client has no key -- which
// after erasure is the correct answer: nothing further should be written
// about a Client whose key is gone, and the caller refuses rather than
// falling back to plaintext.
func Seal(ctx context.Context, tx *sql.Tx, clientID string, plaintext []byte) (jsontext.Value, error) {
	key, err := fetchKey(ctx, tx, clientID)
	if err != nil {
		return nil, err
	}
	gcm, err := newGCM(key)
	if err != nil {
		// coverage:ignore reason: a 32-byte key always yields a valid AES-GCM, not exercised by unit tests
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		// coverage:ignore reason: crypto/rand.Read never fails on a supported platform, not exercised by unit tests
		return nil, fmt.Errorf("clientkey: generate nonce: %w", err)
	}
	// The nonce is prepended to the ciphertext rather than stored beside
	// it: one opaque string is one column, and Open knows where to cut.
	sealed := gcm.Seal(nonce, nonce, plaintext, nil)
	envelope, err := json.Marshal(Sealed{Version: sealedVersion, Enc: base64.StdEncoding.EncodeToString(sealed)})
	if err != nil {
		// coverage:ignore reason: a struct of int and string always marshals cleanly, not exercised by unit tests
		return nil, fmt.Errorf("clientkey: marshal sealed: %w", err)
	}
	return envelope, nil
}

// Envelope is one thing to open: what is stored, the Client the read is
// recorded about, and the fields its plaintext holds. SealedUnder is each
// record whose key may open it, tried in order: a merge leaves an envelope
// under the key of the record it was sealed on.
type Envelope struct {
	ClientID    string
	SealedUnder []string
	Fields      []sealedread.Field
	Stored      jsontext.Value
}

// Opened is what became of one Envelope. Err is ErrNoKey once the key has been
// destroyed -- the whole point of the design, and the case every reader has to
// render rather than treat as an error.
type Opened struct {
	Plaintext []byte
	Err       error
}

// Open decrypts envelopes and records the read: one record for each Client one
// of them was opened for.
func Open(ctx context.Context, tx *sql.Tx, source sealedread.Source, envelopes []Envelope) ([]Opened, error) {
	var under []string
	for _, e := range envelopes {
		under = append(under, e.SealedUnder...)
	}
	k, err := readKeys(ctx, tx, under)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	opened := make([]Opened, len(envelopes))
	var reads []sealedread.Read
	for i, e := range envelopes {
		opened[i].Err = ErrNoKey
		for _, id := range e.SealedUnder {
			if opened[i].Plaintext, opened[i].Err = k.open(id, e.Stored); opened[i].Err == nil {
				break
			}
		}
		if opened[i].Err != nil {
			continue
		}
		at := slices.IndexFunc(reads, func(r sealedread.Read) bool { return r.ClientID == e.ClientID })
		if at < 0 {
			at = len(reads)
			reads = append(reads, sealedread.Read{ClientID: e.ClientID, Source: source})
		}
		reads[at].Fields = append(reads[at].Fields, e.Fields...)
	}
	if err := sealedread.Record(ctx, tx, reads...); err != nil {
		return nil, fmt.Errorf("clientkey: %w", err)
	}
	return opened, nil
}

// OpenUnrecorded decrypts one envelope and records no read. It is only for a
// caller that lets out which fields changed and none of their values; the
// readers test in sealedread holds the list.
func OpenUnrecorded(ctx context.Context, tx *sql.Tx, clientID string, envelope jsontext.Value) ([]byte, error) {
	k, err := readKeys(ctx, tx, []string{clientID})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	return k.open(clientID, envelope)
}

type keys struct{ byClient map[string][]byte }

// KeysQuery is what readKeys runs, exported so its plan can be checked.
const KeysQuery = `SELECT client_id::text, key FROM client_data_keys WHERE client_id = ANY($1::uuid[])`

// readKeys reads the key of each of clientIDs that has one. RLS confines
// it to the caller's own Practice, as it does fetchKey.
func readKeys(ctx context.Context, tx *sql.Tx, clientIDs []string) (keys, error) {
	found := keys{byClient: map[string][]byte{}}
	rows, err := tx.QueryContext(ctx, KeysQuery, clientIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return keys{}, fmt.Errorf("clientkey: read keys: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var clientID string
		var key []byte
		if err := rows.Scan(&clientID, &key); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return keys{}, fmt.Errorf("clientkey: scan key: %w", err)
		}
		found.byClient[clientID] = key
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return keys{}, fmt.Errorf("clientkey: iterate keys: %w", err)
	}
	return found, nil
}

func (k keys) open(clientID string, envelope jsontext.Value) ([]byte, error) {
	var s Sealed
	if err := json.Unmarshal(envelope, &s); err != nil || s.Version != sealedVersion {
		return nil, fmt.Errorf("clientkey: unrecognized sealed envelope")
	}
	raw, err := base64.StdEncoding.DecodeString(s.Enc)
	if err != nil {
		return nil, fmt.Errorf("clientkey: decode sealed envelope: %w", err)
	}
	key, ok := k.byClient[clientID]
	if !ok {
		return nil, ErrNoKey
	}
	gcm, err := newGCM(key)
	if err != nil {
		// coverage:ignore reason: a 32-byte key always yields a valid AES-GCM, not exercised by unit tests
		return nil, err
	}
	if len(raw) < gcm.NonceSize() {
		return nil, fmt.Errorf("clientkey: sealed envelope too short")
	}
	plaintext, err := gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], nil)
	if err != nil {
		return nil, fmt.Errorf("clientkey: open sealed envelope: %w", err)
	}
	return plaintext, nil
}

// fetchKey reads clientID's key, reporting ErrNoKey when the row is
// absent. RLS confines it to the caller's own Practice, so a key is
// never readable across a tenancy boundary.
func fetchKey(ctx context.Context, tx *sql.Tx, clientID string) ([]byte, error) {
	var key []byte
	err := tx.QueryRowContext(ctx, `SELECT key FROM client_data_keys WHERE client_id = $1`, clientID).Scan(&key)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNoKey
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("clientkey: fetch key: %w", err)
	}
	return key, nil
}

func newGCM(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		// coverage:ignore reason: a 32-byte key is always a valid AES key, not exercised by unit tests
		return nil, fmt.Errorf("clientkey: new cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		// coverage:ignore reason: AES always has a GCM-compatible block size, not exercised by unit tests
		return nil, fmt.Errorf("clientkey: new gcm: %w", err)
	}
	return gcm, nil
}
