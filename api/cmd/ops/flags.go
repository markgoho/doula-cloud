package main

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/opsapi"
)

const maxSegmentNameLength = 80

const (
	fieldPracticeID = "practiceId"
	fieldSegmentID  = "segmentId"
	fieldName       = "name"
	fieldOn         = "on"
	fieldIn         = "in"
	fieldFlag       = "flag"
)

const (
	msgFlagNotFound       = "There is no Flag at this address."
	msgSegmentNotFound    = "There is no Segment at this address."
	msgFlagPracticeID     = "No Practice has this ID, or it has been deleted"
	msgFlagSegmentID      = "Choose a Segment"
	msgSegmentName        = "Enter a name for the Segment, up to 80 characters"
	msgSegmentNameTaken   = "Another Segment has this name. Enter a different one"
	msgSegmentSameName    = "The Segment already has this name. Enter a different one"
	msgSegmentStillListed = "This Segment cannot be deleted while a Flag lists it. Take it off %s first."
)

// flagState is what the database holds about every Flag and Segment. Both
// lists are the operator's own and short, so each read takes them whole.
type flagState struct {
	everyone  map[flag.Key]bool
	practices map[flag.Key][]opsapi.ListedPractice
	segments  []opsapi.SegmentRow
}

func readFlagState(ctx context.Context, tx *sql.Tx) (flagState, error) {
	state := flagState{everyone: map[flag.Key]bool{}, practices: map[flag.Key][]opsapi.ListedPractice{}}
	err := eachRow(ctx, tx, func(rows *sql.Rows) error {
		var key flag.Key
		err := rows.Scan(&key)
		state.everyone[key] = true
		return err //nolint:wrapcheck // eachRow wraps it
	}, `SELECT flag_key FROM ops_flag_everyone()`)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return state, err
	}
	err = eachRow(ctx, tx, func(rows *sql.Rows) error {
		var key flag.Key
		var p opsapi.ListedPractice
		err := rows.Scan(&key, &p.ID, &p.Name, &p.Deleted)
		state.practices[key] = append(state.practices[key], p)
		return err //nolint:wrapcheck // eachRow wraps it
	}, `SELECT flag_key, practice_id, name, deleted FROM ops_flag_practices()`)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return state, err
	}
	state.segments, err = readSegments(ctx, tx)
	return state, err
}

func eachRow(ctx context.Context, tx *sql.Tx, scan func(*sql.Rows) error, query string, args ...any) error {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("read flags: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		if err := scan(rows); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return fmt.Errorf("scan flags: %w", err)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("read flags: %w", err)
	}
	return nil
}

// A key the registry no longer holds is left out of what lists the Segment.
func readSegments(ctx context.Context, tx *sql.Tx) ([]opsapi.SegmentRow, error) {
	segments := []opsapi.SegmentRow{}
	err := eachRow(ctx, tx, func(rows *sql.Rows) error {
		var s opsapi.SegmentRow
		var keys []byte
		if err := rows.Scan(&s.ID, &s.Name, &s.PracticeCount, &keys); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return err //nolint:wrapcheck // eachRow wraps it
		}
		err := json.Unmarshal(keys, &s.Flags)
		s.Flags = slices.DeleteFunc(s.Flags, func(key flag.Key) bool {
			_, registered := flag.ByKey(key)
			return !registered
		})
		segments = append(segments, s)
		return err //nolint:wrapcheck // eachRow wraps it
	}, `SELECT id, name, practice_count, flag_keys FROM ops_segments()`)
	return segments, err
}

func (s flagState) view(f flag.Flag) opsapi.FlagView {
	v := opsapi.FlagView{
		Key: f.Key(), Description: f.Description(), Issue: f.Issue(),
		OnForEveryone: s.everyone[f.Key()],
		Practices:     append([]opsapi.ListedPractice{}, s.practices[f.Key()]...),
		Segments:      []opsapi.SegmentRow{},
		OtherSegments: []opsapi.SegmentRow{},
	}
	for _, segment := range s.segments {
		if slices.Contains(segment.Flags, f.Key()) {
			v.Segments = append(v.Segments, segment)
		} else {
			v.OtherSegments = append(v.OtherSegments, segment)
		}
	}
	return v
}

func readFlagView(ctx context.Context, tx *sql.Tx, f flag.Flag) (opsapi.FlagView, error) {
	state, err := readFlagState(ctx, tx)
	return state.view(f), err
}

var errNoSegment = errors.New("no such segment")

func readSegmentView(ctx context.Context, tx *sql.Tx, id string) (opsapi.SegmentView, error) {
	segments, err := readSegments(ctx, tx)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.SegmentView{}, err
	}
	i := slices.IndexFunc(segments, func(s opsapi.SegmentRow) bool { return s.ID == id })
	if i < 0 {
		return opsapi.SegmentView{}, errNoSegment
	}
	v := opsapi.SegmentView{ID: id, Name: segments[i].Name, Flags: segments[i].Flags, Practices: []opsapi.ListedPractice{}}
	err = eachRow(ctx, tx, func(rows *sql.Rows) error {
		var p opsapi.ListedPractice
		err := rows.Scan(&p.ID, &p.Name, &p.Deleted)
		v.Practices = append(v.Practices, p)
		return err //nolint:wrapcheck // eachRow wraps it
	}, `SELECT practice_id, name, deleted FROM ops_segment_practices($1)`, id)
	return v, err
}

// practiceName is the Practice's name. A Practice that is not on file is
// refused, and so is a deleted one while adding.
func practiceName(ctx context.Context, tx *sql.Tx, id string, adding bool) (string, error) {
	if _, err := uuid.Parse(id); err != nil {
		return "", refuseField(fieldPracticeID, msgFlagPracticeID)
	}
	var name string
	var deleted bool
	err := tx.QueryRowContext(ctx, `SELECT name, deleted FROM ops_operator_log_names(ARRAY[$1::uuid], '{}')`, id).Scan(&name, &deleted)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && deleted && adding) {
		return "", refuseField(fieldPracticeID, msgFlagPracticeID)
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return "", fmt.Errorf("read practice: %w", err)
	}
	return name, nil
}

// answerRead answers what read returns from a read-only transaction.
func answerRead[T any](w apierr.Reply[T], r *http.Request, db *sql.DB, read func(context.Context, *sql.Tx) (T, error)) {
	tx, ok := dbtx.BeginReadOnly(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}
	defer dbtx.Rollback(tx)
	v, err := read(r.Context(), tx)
	if err != nil {
		writeChangeError(w, err)
		return
	}
	w.JSON(http.StatusOK, v)
}

func flagFrom(w http.ResponseWriter, r *http.Request) (flag.Flag, bool) {
	f, ok := flag.ByKey(flag.Key(r.PathValue("flagKey")))
	if !ok {
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgFlagNotFound, nil)
	}
	return f, ok
}

func flagList(db *sql.DB) apierr.Endpoint[opsapi.FlagList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FlagList], r *http.Request) {
		answerRead(w, r, db, func(ctx context.Context, tx *sql.Tx) (opsapi.FlagList, error) {
			state, err := readFlagState(ctx, tx)
			list := opsapi.FlagList{Items: []opsapi.FlagRow{}}
			for _, f := range flag.Registered() {
				v := state.view(f)
				list.Items = append(list.Items, opsapi.FlagRow{
					Key: v.Key, Description: v.Description, Issue: v.Issue, OnForEveryone: v.OnForEveryone,
					PracticeCount: len(v.Practices), SegmentCount: len(v.Segments),
				})
			}
			return list, err
		})
	})
}

func flagRead(db *sql.DB) apierr.Endpoint[opsapi.FlagView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FlagView], r *http.Request) {
		f, ok := flagFrom(w, r)
		if !ok {
			return
		}
		answerRead(w, r, db, func(ctx context.Context, tx *sql.Tx) (opsapi.FlagView, error) { return readFlagView(ctx, tx, f) })
	})
}

func segmentList(db *sql.DB) apierr.Endpoint[opsapi.SegmentList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SegmentList], r *http.Request) {
		answerRead(w, r, db, func(ctx context.Context, tx *sql.Tx) (opsapi.SegmentList, error) {
			segments, err := readSegments(ctx, tx)
			return opsapi.SegmentList{Items: segments}, err
		})
	})
}

func segmentRead(db *sql.DB) apierr.Endpoint[opsapi.SegmentView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SegmentView], r *http.Request) {
		answerRead(w, r, db, func(ctx context.Context, tx *sql.Tx) (opsapi.SegmentView, error) {
			return readSegmentView(ctx, tx, r.PathValue(fieldSegmentID))
		})
	})
}

func flagRequest(w http.ResponseWriter, r *http.Request, fields map[string]bool, req any) (flag.Flag, string, bool) {
	f, ok := flagFrom(w, r)
	if !ok {
		return f, "", false
	}
	requestKey, ok := changeRequest(w, r, fields, req)
	return f, requestKey, ok
}

func flagViewOf(f flag.Flag) func(context.Context, *sql.Tx, opsapi.ActDetails) (opsapi.FlagView, error) {
	return func(ctx context.Context, tx *sql.Tx, _ opsapi.ActDetails) (opsapi.FlagView, error) {
		return readFlagView(ctx, tx, f)
	}
}

func segmentViewOf(id string) func(context.Context, *sql.Tx, opsapi.ActDetails) (opsapi.SegmentView, error) {
	return func(ctx context.Context, tx *sql.Tx, _ opsapi.ActDetails) (opsapi.SegmentView, error) {
		return readSegmentView(ctx, tx, id)
	}
}

type flagEveryoneRequest struct {
	On bool `json:"on"`
}

func flagEveryoneAct(db *sql.DB) apierr.Endpoint[opsapi.FlagView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FlagView], r *http.Request) {
		var req flagEveryoneRequest
		f, requestKey, ok := flagRequest(w, r, map[string]bool{fieldOn: true}, &req)
		if !ok {
			return
		}
		takeChange(w, r, db, change[opsapi.FlagView]{
			action: opsapi.ActFlagEveryoneChanged, requestKey: requestKey,
			same: map[string]any{fieldFlag: f.Key(), fieldOn: req.On},
			make: func(ctx context.Context, tx *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
				err := applyChange(ctx, tx, already("This Flag", "on for everyone", req.On), `SELECT ops_set_flag_everyone($1, $2)`, f.Key(), req.On)
				return nil, opsapi.FlagEveryoneChangedDetails{RequestKey: requestKey, Flag: string(f.Key()), On: req.On}, err
			},
			view: flagViewOf(f),
		})
	})
}

type flagPracticeRequest struct {
	PracticeID string `json:"practiceId"`
	On         bool   `json:"on"`
}

func flagPracticeAct(db *sql.DB) apierr.Endpoint[opsapi.FlagView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FlagView], r *http.Request) {
		var req flagPracticeRequest
		f, requestKey, ok := flagRequest(w, r, map[string]bool{fieldPracticeID: true, fieldOn: true}, &req)
		if !ok {
			return
		}
		id := strings.ToLower(strings.TrimSpace(req.PracticeID))
		takeChange(w, r, db, change[opsapi.FlagView]{
			action: opsapi.ActFlagPracticeChanged, requestKey: requestKey,
			same: map[string]any{fieldFlag: f.Key(), fieldOn: req.On, fieldPracticeID: id},
			make: func(ctx context.Context, tx *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
				name, err := practiceName(ctx, tx, id, req.On)
				if err != nil {
					return nil, nil, err
				}
				err = applyChange(ctx, tx, already(name, "listed on this Flag", req.On), `SELECT ops_set_flag_practice($1, $2, $3)`, f.Key(), id, req.On)
				return practiceSubject(id), opsapi.FlagPracticeChangedDetails{RequestKey: requestKey, Flag: string(f.Key()), On: req.On}, err
			},
			view: flagViewOf(f),
		})
	})
}

type flagSegmentRequest struct {
	SegmentID string `json:"segmentId"`
	On        bool   `json:"on"`
}

func flagSegmentAct(db *sql.DB) apierr.Endpoint[opsapi.FlagView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FlagView], r *http.Request) {
		var req flagSegmentRequest
		f, requestKey, ok := flagRequest(w, r, map[string]bool{fieldSegmentID: true, fieldOn: true}, &req)
		if !ok {
			return
		}
		takeChange(w, r, db, change[opsapi.FlagView]{
			action: opsapi.ActFlagSegmentChanged, requestKey: requestKey,
			same: map[string]any{fieldFlag: f.Key(), fieldOn: req.On, fieldSegmentID: req.SegmentID},
			make: func(ctx context.Context, tx *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
				segment, err := readSegmentView(ctx, tx, req.SegmentID)
				if errors.Is(err, errNoSegment) {
					return nil, nil, refuseField(fieldSegmentID, msgFlagSegmentID)
				}
				if err != nil {
					// coverage:ignore reason: DB failure, not exercised by unit tests
					return nil, nil, err
				}
				err = applyChange(ctx, tx, already(segment.Name, "listed on this Flag", req.On), `SELECT ops_set_flag_segment($1, $2, $3)`, f.Key(), segment.ID, req.On)
				return nil, opsapi.FlagSegmentChangedDetails{
					RequestKey: requestKey, Flag: string(f.Key()), SegmentID: segment.ID, SegmentName: segment.Name, On: req.On,
				}, err
			},
			view: flagViewOf(f),
		})
	})
}

type segmentNameRequest struct {
	Name string `json:"name"`
}

// nameOf is the name trimmed, or why it is refused.
func (req segmentNameRequest) nameOf() (string, error) {
	name := strings.TrimSpace(req.Name)
	if n := utf8.RuneCountInString(name); n == 0 || n > maxSegmentNameLength {
		return "", refuseField(fieldName, msgSegmentName)
	}
	return name, nil
}

// segmentNameAct takes the change named makes of the name in the request.
func segmentNameAct(db *sql.DB, named func(r *http.Request, requestKey string, req segmentNameRequest) change[opsapi.SegmentView]) apierr.Endpoint[opsapi.SegmentView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SegmentView], r *http.Request) {
		var req segmentNameRequest
		requestKey, ok := changeRequest(w, r, map[string]bool{fieldName: true}, &req)
		if !ok {
			return
		}
		takeChange(w, r, db, named(r, requestKey, req))
	})
}

func segmentCreateAct(db *sql.DB) apierr.Endpoint[opsapi.SegmentView] {
	return segmentNameAct(db, func(_ *http.Request, requestKey string, req segmentNameRequest) change[opsapi.SegmentView] {
		return change[opsapi.SegmentView]{
			action: opsapi.ActSegmentCreated, requestKey: requestKey,
			same: map[string]any{fieldName: strings.TrimSpace(req.Name)},
			make: func(ctx context.Context, tx *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
				name, err := req.nameOf()
				if err != nil {
					return nil, nil, err
				}
				var id *string
				if err := tx.QueryRowContext(ctx, `SELECT ops_create_segment($1)`, name).Scan(&id); err != nil {
					// coverage:ignore reason: DB failure, not exercised by unit tests
					return nil, nil, fmt.Errorf("create segment: %w", err)
				}
				if id == nil {
					return nil, nil, refuseField(fieldName, msgSegmentNameTaken)
				}
				return nil, opsapi.SegmentCreatedDetails{RequestKey: requestKey, SegmentID: *id, Name: name}, nil
			},
			view: func(ctx context.Context, tx *sql.Tx, details opsapi.ActDetails) (opsapi.SegmentView, error) {
				return readSegmentView(ctx, tx, details.(opsapi.SegmentCreatedDetails).SegmentID) //nolint:forcetypeassert // the action's own details type
			},
		}
	})
}

func segmentRenameAct(db *sql.DB) apierr.Endpoint[opsapi.SegmentView] {
	return segmentNameAct(db, func(r *http.Request, requestKey string, req segmentNameRequest) change[opsapi.SegmentView] {
		id := r.PathValue(fieldSegmentID)
		return change[opsapi.SegmentView]{
			action: opsapi.ActSegmentRenamed, requestKey: requestKey,
			same: map[string]any{fieldName: strings.TrimSpace(req.Name), fieldSegmentID: id},
			make: onSegment(id, func(ctx context.Context, tx *sql.Tx, segment opsapi.SegmentView) (*actSubject, opsapi.ActDetails, error) {
				name, err := req.nameOf()
				if err != nil {
					return nil, nil, err
				}
				if name == segment.Name {
					return nil, nil, refuseField(fieldName, msgSegmentSameName)
				}
				var renamed bool
				if err := tx.QueryRowContext(ctx, `SELECT ops_rename_segment($1, $2)`, id, name).Scan(&renamed); err != nil {
					// coverage:ignore reason: DB failure, not exercised by unit tests
					return nil, nil, fmt.Errorf("rename segment: %w", err)
				}
				if !renamed {
					return nil, nil, refuseField(fieldName, msgSegmentNameTaken)
				}
				return nil, opsapi.SegmentRenamedDetails{RequestKey: requestKey, SegmentID: id, Before: segment.Name, Name: name}, nil
			}),
			view: segmentViewOf(id),
		}
	})
}

func joinKeys(keys []flag.Key) string {
	words := make([]string, len(keys))
	for i, key := range keys {
		words[i] = string(key)
	}
	return strings.Join(words, ", ")
}

// onSegment reads the Segment a change is about, then makes the change.
func onSegment(id string, makeOn func(context.Context, *sql.Tx, opsapi.SegmentView) (*actSubject, opsapi.ActDetails, error)) func(context.Context, *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
	return func(ctx context.Context, tx *sql.Tx) (*actSubject, opsapi.ActDetails, error) {
		segment, err := readSegmentView(ctx, tx, id)
		if err != nil {
			return nil, nil, err
		}
		return makeOn(ctx, tx, segment)
	}
}

type segmentPracticeRequest struct {
	PracticeID string `json:"practiceId"`
	In         bool   `json:"in"`
}

func segmentPracticeAct(db *sql.DB) apierr.Endpoint[opsapi.SegmentView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SegmentView], r *http.Request) {
		var req segmentPracticeRequest
		requestKey, ok := changeRequest(w, r, map[string]bool{fieldPracticeID: true, fieldIn: true}, &req)
		if !ok {
			return
		}
		segmentID := r.PathValue(fieldSegmentID)
		id := strings.ToLower(strings.TrimSpace(req.PracticeID))
		takeChange(w, r, db, change[opsapi.SegmentView]{
			action: opsapi.ActSegmentPracticeChanged, requestKey: requestKey,
			same: map[string]any{fieldSegmentID: segmentID, fieldIn: req.In, fieldPracticeID: id},
			make: onSegment(segmentID, func(ctx context.Context, tx *sql.Tx, segment opsapi.SegmentView) (*actSubject, opsapi.ActDetails, error) {
				name, err := practiceName(ctx, tx, id, req.In)
				if err != nil {
					return nil, nil, err
				}
				err = applyChange(ctx, tx, already(name, "in this Segment", req.In), `SELECT ops_set_segment_practice($1, $2, $3)`, segmentID, id, req.In)
				return practiceSubject(id), opsapi.SegmentPracticeChangedDetails{
					RequestKey: requestKey, SegmentID: segmentID, SegmentName: segment.Name, In: req.In,
				}, err
			}),
			view: segmentViewOf(segmentID),
		})
	})
}

func segmentDeleteAct(db *sql.DB) apierr.Endpoint[opsapi.SegmentDeleted] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SegmentDeleted], r *http.Request) {
		requestKey, ok := changeRequest(w, r, map[string]bool{}, &struct{}{})
		if !ok {
			return
		}
		id := r.PathValue(fieldSegmentID)
		takeChange(w, r, db, change[opsapi.SegmentDeleted]{
			action: opsapi.ActSegmentDeleted, requestKey: requestKey,
			same: map[string]any{fieldSegmentID: id},
			make: onSegment(id, func(ctx context.Context, tx *sql.Tx, segment opsapi.SegmentView) (*actSubject, opsapi.ActDetails, error) {
				practiceIDs := []string{}
				for _, p := range segment.Practices {
					practiceIDs = append(practiceIDs, p.ID)
				}
				err := applyChange(ctx, tx, fmt.Sprintf(msgSegmentStillListed, joinKeys(segment.Flags)), `SELECT ops_delete_segment($1, $2)`, id, flag.Keys())
				return nil, opsapi.SegmentDeletedDetails{RequestKey: requestKey, SegmentID: id, Name: segment.Name, PracticeIDs: practiceIDs}, err
			}),
			view: func(_ context.Context, _ *sql.Tx, details opsapi.ActDetails) (opsapi.SegmentDeleted, error) {
				return opsapi.SegmentDeleted{Name: details.(opsapi.SegmentDeletedDetails).Name}, nil //nolint:forcetypeassert // the action's own details type
			},
		})
	})
}
