package client

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

const (
	noteBodyMaxChars  = 4000
	notesPageSize     = 30
	msgNoteBodyNeeded = "Write something in the note before you save it."
	msgNoteNotFound   = "That note is not here."
	msgNoteNotYours   = "Only the person who wrote a note can change it."
	msgNoteNotRemover = "Only the person who wrote a note, an Owner or an Admin can remove it."
)

// Note is one Staff-only note on a Client. CanChange and CanRemove are
// decided here for the reader, so a screen decides nothing.
type Note struct {
	ID         string     `json:"id"`
	Body       string     `json:"body"`
	AuthorName string     `json:"authorName"`
	AuthorID   string     `json:"authorId"`
	CreatedAt  time.Time  `json:"createdAt"`
	ChangedAt  *time.Time `json:"changedAt,omitempty"`
	CanChange  bool       `json:"canChange"`
	CanRemove  bool       `json:"canRemove"`
}

// NotesPage is one page of a Client's notes, newest first.
type NotesPage struct {
	Items      []Note  `json:"items"`
	NextCursor *string `json:"nextCursor,omitempty"`
	HasMore    bool    `json:"hasMore"`
}

// NoteRequest is the body of a note's create and change.
type NoteRequest struct {
	Body string `json:"body"`
}

func msgNoteBodyTooLong(chars int) string {
	return fmt.Sprintf("A note can be up to %d characters. Yours is %d over, so shorten it and save again.", noteBodyMaxChars, chars-noteBodyMaxChars)
}

func readNoteBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	var req NoteRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return "", false
	}
	body := strings.TrimSpace(req.Body)
	if body == "" {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "body", msgNoteBodyNeeded)
		return "", false
	}
	if chars := utf8.RuneCountInString(body); chars > noteBodyMaxChars {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "body", msgNoteBodyTooLong(chars))
		return "", false
	}
	return body, true
}

// NotesListHandler reads a Client's notes, thirty a page, newest first.
func NotesListHandler() apierr.Endpoint[NotesPage] {
	return staffauth.HandlerOf(func(w apierr.Reply[NotesPage], r *http.Request, c staffauth.Call) {
		if page, ok := notesPageFor(w, r, c); ok {
			apierr.WriteJSON(w, http.StatusOK, page)
		}
	}, staffauth.Client())
}

func notesPageFor(w http.ResponseWriter, r *http.Request, c staffauth.Call) (NotesPage, bool) {
	after, ok := pagecursor.FromQuery(w, r, decodeNotesCursor, pagecursor.MsgInvalidCursor)
	if !ok {
		return NotesPage{}, false
	}
	page, err := readNotes(r.Context(), c, after)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return NotesPage{}, false
	}
	return page, true
}

// NoteCreateHandler adds a note to a Client.
func NoteCreateHandler() apierr.Endpoint[Note] {
	return staffauth.HandlerOf(func(w apierr.Reply[Note], r *http.Request, c staffauth.Call) {
		if !clientstanding.ActAddNote.Require(w, r, c.Tx, c.ClientID) {
			return
		}
		sealed, now, ok := readAndSealNote(w, r, c)
		if !ok {
			return
		}
		var id string
		if err := c.Tx.QueryRowContext(r.Context(),
			`INSERT INTO client_notes (practice_id, client_id, sealed_under_client_id, author_staff_id, body, created_at)
			 VALUES ($1, $2, $2, $3, $4, $5) RETURNING id`,
			c.PracticeID, c.ClientID, c.StaffID, []byte(sealed), now,
		).Scan(&id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := recordNoteEvent(r.Context(), c, eventNoteAdded, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeNote(w, r, c, id, http.StatusCreated)
	}, staffauth.Client())
}

// NoteChangeHandler corrects a note. Only its author may.
func NoteChangeHandler() apierr.Endpoint[Note] {
	return staffauth.HandlerOf(func(w apierr.Reply[Note], r *http.Request, c staffauth.Call) {
		noteID, ok := requireNoteOnPath(w, r, c, msgNoteNotYours, func(authorID string) bool { return authorID == c.StaffID })
		if !ok {
			return
		}
		if !clientstanding.ActChangeNote.Require(w, r, c.Tx, c.ClientID) {
			return
		}
		sealed, now, ok := readAndSealNote(w, r, c)
		if !ok {
			return
		}
		res, err := c.Tx.ExecContext(r.Context(),
			`UPDATE client_notes SET body = $2, sealed_under_client_id = $3, changed_at = GREATEST($4, created_at)
			 WHERE id = $1 AND author_staff_id = $5`,
			noteID, []byte(sealed), c.ClientID, now, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if n, _ := res.RowsAffected(); n != 1 {
			// coverage:ignore reason: requireNote and the author check above admit only a row this UPDATE's policy admits too, so a zero is a lost race, not a reachable state
			apierr.WriteError(w, msgNoteNotFound, http.StatusNotFound)
			return
		}
		if err := recordNoteEvent(r.Context(), c, eventNoteChanged, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		writeNote(w, r, c, noteID, http.StatusOK)
	}, staffauth.Client(), staffauth.PathID("note", "noteId"))
}

// NoteRemoveHandler removes a note. Its author, an Owner or an Admin may.
func NoteRemoveHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		noteID, ok := requireNoteOnPath(w, r, c, msgNoteNotRemover, func(authorID string) bool {
			return authorID == c.StaffID || c.Reader.IsOwnerOrAdmin()
		})
		if !ok {
			return
		}
		res, err := c.Tx.ExecContext(r.Context(), `DELETE FROM client_notes WHERE id = $1`, noteID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if n, _ := res.RowsAffected(); n != 1 {
			// coverage:ignore reason: requireNote and the role check above admit only a row this DELETE's policy admits too, so a zero is a lost race, not a reachable state
			apierr.WriteError(w, msgNoteNotFound, http.StatusNotFound)
			return
		}
		if err := recordNoteEvent(r.Context(), c, eventNoteRemoved, clock.Now(r.Context()).UTC()); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.Client(), staffauth.PathID("note", "noteId"))
}

func decodeNotesCursor(s string) (pagecursor.Cursor, error) {
	cur, err := pagecursor.Decode(s)
	if err != nil {
		return cur, fmt.Errorf("client: notes cursor: %w", err)
	}
	if _, err := uuid.Parse(cur.ID); err != nil {
		return cur, fmt.Errorf("client: notes cursor: %w", err)
	}
	return cur, nil
}

func sealNoteBody(ctx context.Context, c staffauth.Call, clientID, body string) (jsontext.Value, error) {
	if err := clientkey.Ensure(ctx, c.Tx, c.PracticeID, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: ensure client key: %w", err)
	}
	sealed, err := clientkey.Seal(ctx, c.Tx, clientID, []byte(body))
	if err != nil {
		// coverage:ignore reason: Ensure above has just made the key, so the only way here is a record that cannot hold one, which the Act refuses first
		return nil, fmt.Errorf("client: seal note: %w", err)
	}
	return sealed, nil
}

// readAndSealNote reads and checks the request's body, then seals it under the
// Client's key, answering the request itself when it cannot.
func readAndSealNote(w http.ResponseWriter, r *http.Request, c staffauth.Call) (sealed jsontext.Value, now time.Time, ok bool) {
	body, ok := readNoteBody(w, r)
	if !ok {
		return nil, time.Time{}, false
	}
	now = clock.Now(r.Context()).UTC()
	sealed, err := sealNoteBody(r.Context(), c, c.ClientID, body)
	if err != nil {
		// coverage:ignore reason: Ensure has just made the key and the Act refused every record that cannot hold one, so only a DB failure reaches here
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, time.Time{}, false
	}
	return sealed, now, true
}

// requireNoteOnPath finds the note the path names, then refuses with denied
// unless mayAct admits the person who wrote it.
func requireNoteOnPath(w http.ResponseWriter, r *http.Request, c staffauth.Call, denied string, mayAct func(authorID string) bool) (noteID string, ok bool) {
	noteID = c.ID("noteId")
	authorID, ok := requireNote(w, r, c, noteID)
	if !ok {
		return "", false
	}
	if !mayAct(authorID) {
		apierr.WriteError(w, denied, http.StatusForbidden)
		return "", false
	}
	return noteID, true
}

// requireNote 404s a note that is not on this Client at this Practice, and
// returns who wrote it.
func requireNote(w http.ResponseWriter, r *http.Request, c staffauth.Call, noteID string) (authorID string, ok bool) {
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT author_staff_id FROM client_notes WHERE id = $1 AND client_id = $2 AND practice_id = $3`,
		noteID, c.ClientID, c.PracticeID).Scan(&authorID)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, msgNoteNotFound, http.StatusNotFound)
		return "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false
	}
	return authorID, true
}

func recordNoteEvent(ctx context.Context, c staffauth.Call, et eventType, at time.Time) error {
	if err := activity.Record(ctx, c.Tx, activity.Entry{
		PracticeID:  c.PracticeID,
		SubjectKind: activity.SubjectClient,
		SubjectID:   c.ClientID,
		Action:      string(et),
		Diff:        jsontext.Value("{}"),
		Actor:       activity.StaffActor(c.StaffID),
		CreatedAt:   at,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: record %s: %w", et, err)
	}
	return nil
}

func writeNote(w apierr.Reply[Note], r *http.Request, c staffauth.Call, noteID string, status int) {
	notes, err := queryNotes(r.Context(), c, `AND n.id = $3`, []any{noteID}, 1)
	if err != nil || len(notes) != 1 {
		// coverage:ignore reason: the row was written in this transaction, so a read that finds none is a DB failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	apierr.WriteJSON(w, status, notes[0])
}

func readNotes(ctx context.Context, c staffauth.Call, after *pagecursor.Cursor) (NotesPage, error) {
	where, args := "", []any(nil)
	if after != nil {
		where, args = `AND (n.created_at, n.id) < ($3, $4::uuid)`, []any{after.At, after.ID}
	}
	notes, err := queryNotes(ctx, c, where, args, notesPageSize+1)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return NotesPage{}, err
	}
	page := NotesPage{Items: notes}
	if len(notes) > notesPageSize {
		page.Items = notes[:notesPageSize]
		page.HasMore = true
		last := page.Items[len(page.Items)-1]
		next := pagecursor.Encode(last.CreatedAt, last.ID)
		page.NextCursor = &next
	}
	return page, nil
}

const (
	notesSelect = `SELECT n.id, n.author_staff_id, s.name, n.created_at, n.changed_at, n.sealed_under_client_id, n.body
		FROM client_notes n LEFT JOIN staff s ON s.id = n.author_staff_id
		WHERE n.practice_id = $1 AND n.client_id = $2 `
	notesOrder = ` ORDER BY n.created_at DESC, n.id DESC LIMIT $`
)

type noteRow struct {
	note        Note
	sealedUnder string
	sealed      []byte
}

func queryNotes(ctx context.Context, c staffauth.Call, where string, extra []any, limit int) ([]Note, error) {
	args := append([]any{c.PracticeID, c.ClientID}, extra...)
	args = append(args, limit)
	query := notesSelect + where + notesOrder + fmt.Sprint(len(args)) //nolint:gosec // the interpolated text is this package's own constants and a numeric placeholder index; every value is bound
	rows, err := c.Tx.QueryContext(ctx, query, args...)               //nolint:gosec // the interpolated text is this function's own constants and numeric placeholder indices; every value is bound
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read notes: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var read []noteRow
	for rows.Next() {
		var row noteRow
		var name sql.NullString
		var changed sql.NullTime
		if err := rows.Scan(&row.note.ID, &row.note.AuthorID, &name, &row.note.CreatedAt, &changed, &row.sealedUnder, &row.sealed); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan note: %w", err)
		}
		row.note.AuthorName = activity.DepartedStaffName
		if name.Valid {
			row.note.AuthorName = name.String
		}
		if changed.Valid {
			row.note.ChangedAt = &changed.Time
		}
		read = append(read, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate notes: %w", err)
	}
	_ = rows.Close()

	sealed := make([]sealedBody, len(read))
	for i, row := range read {
		sealed[i] = sealedBody{c.ClientID, row.sealedUnder, row.sealed}
	}
	bodies, err := openNoteBodies(ctx, c.Tx, sealedread.Notes, sealed)
	if err != nil {
		// coverage:ignore reason: a note outlives its key only if erasure skipped it, which the erase tests rule out
		return nil, err
	}

	notes := make([]Note, 0, len(read))
	for i, row := range read {
		row.note.Body = bodies[i]
		row.note.CanChange = row.note.AuthorID == c.StaffID
		row.note.CanRemove = row.note.AuthorID == c.StaffID || c.Reader.IsOwnerOrAdmin()
		notes = append(notes, row.note)
	}
	return notes, nil
}

type sealedBody struct {
	clientID string
	under    string
	envelope []byte
}

func openNoteBodies(ctx context.Context, tx *sql.Tx, source sealedread.Source, sealed []sealedBody) ([]string, error) {
	envelopes := make([]clientkey.Envelope, len(sealed))
	for i, s := range sealed {
		envelopes[i] = clientkey.Envelope{ClientID: s.clientID, SealedUnder: []string{s.under}, Fields: []sealedread.Field{sealedread.Note}, Stored: s.envelope}
	}
	opened, err := clientkey.Open(ctx, tx, source, envelopes)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: open notes: %w", err)
	}
	bodies := make([]string, len(sealed))
	for i, o := range opened {
		if o.Err != nil {
			return nil, fmt.Errorf("client: open note: %w", o.Err)
		}
		bodies[i] = string(o.Plaintext)
	}
	return bodies, nil
}
