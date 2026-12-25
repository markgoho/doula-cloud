// Package activity is the one audit log ADR-0022 asks for
// (docs/adr/0022-one-activity-log-with-a-subject-and-three-kinds-of-
// actor.md): a row names what it happened to -- SubjectKind and
// SubjectID -- rather than living in a table named after that thing.
// staffauth, client and clientfieldtemplate all record their history
// through Record rather than each holding its own INSERT.
package activity

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"time"

	"doula-cloud/api/internal/devicetime"
)

// ActorKind is the ADR's five kinds of actor -- staff, client, system,
// operator and support person: a Client's own signature or payment is her
// act, not the product's, the product acting on its own behalf is a distinct third
// case, and a Platform operator is a person acting for DoulaCloud
// (ADR-0022's amendment of 2026-10-31). A Client's Support Person is never
// recorded as the Client (ADR-0083).
type ActorKind string

// The ActorKind values ADR-0022 and ADR-0083 name.
const (
	ActorStaff         ActorKind = "staff"
	ActorClient        ActorKind = "client"
	ActorSystem        ActorKind = "system"
	ActorOperator      ActorKind = "operator"
	ActorSupportPerson ActorKind = "support_person"
)

// Actor is who did it. At most one of its ids is set, matching Kind --
// StaffActor, ClientActor, SystemActor, OperatorActor and
// SupportPersonActor are the only way to build one, so a caller cannot
// reach Record with a mismatched pair.
type Actor struct {
	Kind            ActorKind
	StaffID         string
	ClientID        string
	OperatorActID   string
	SupportPersonID string
}

// StaffActor is a Staff member acting -- most of the product's history.
func StaffActor(staffID string) Actor { return Actor{Kind: ActorStaff, StaffID: staffID} }

// ClientActor is the Client herself acting -- signing, paying -- never
// folded into ActorSystem (ADR-0022's "Considered and rejected").
func ClientActor(clientID string) Actor { return Actor{Kind: ActorClient, ClientID: clientID} }

// SystemActor is DoulaCloud acting with nobody asking. Displays as
// "DoulaCloud", never "System" (ADR-0022).
func SystemActor() Actor { return Actor{Kind: ActorSystem} }

// OperatorActor is a Platform operator acting on one Practice from ops,
// keyed to the operator_acts row that records the act. Record writes it
// through record_operator_activity (00147), which only ops_runtime may
// execute; set Entry.CreatedAt from clock.Now(ctx).
func OperatorActor(operatorActID string) Actor {
	return Actor{Kind: ActorOperator, OperatorActID: operatorActID}
}

// SupportPersonActor is a Client's Support Person acting (ADR-0083).
func SupportPersonActor(supportPersonID string) Actor {
	return Actor{Kind: ActorSupportPerson, SupportPersonID: supportPersonID}
}

// Entry is one row: what it happened to (SubjectKind, SubjectID), what
// happened (Action), the diff, and the Actor. Diff is already-marshaled
// JSON -- each caller shapes its own diff (a per-field change map, a
// whole-array before/after, a typed field's before/after), and Record
// has no reason to know any of those shapes.
type Entry struct {
	PracticeID  string
	SubjectKind string
	SubjectID   string
	Action      string
	Diff        jsontext.Value
	Actor       Actor
	// CreatedAt is the instant the row records, when its write site has to
	// name it: a row that is evidence of when a person did something reads
	// the server's clock.Now(ctx) (#1547's agreement at signup). Zero keeps
	// the column's DEFAULT now(), which every other write site uses, and the
	// server's clock for a write a device held (#1933), whose own time
	// Record writes beside it.
	CreatedAt time.Time
	// ID is the row's id, when its write site has to choose it: every reader
	// orders rows of one instant by id, so several rows written together read
	// in the order of their ids (#4051). Empty lets the database choose.
	ID string
}

// RecordOption configures a Record call.
type RecordOption func(*recordConfig)

type recordConfig struct {
	widenToPractice string
	about           map[string]string
	id              string
	at              time.Time
}

// WithID is Entry.ID for a caller of RecordOnEngagement.
func WithID(id string) RecordOption {
	return func(c *recordConfig) { c.id = id }
}

// At sets the row's Entry.CreatedAt, for a caller that names no Entry.
func At(instant time.Time) RecordOption {
	return func(c *recordConfig) { c.at = instant }
}

// About adds key with id to the row's diff: the record the entry is about,
// such as the Contract an Engagement entry names (#3623). Each write site
// that knows the record passes it, so a reader never infers it.
func About(key, id string) RecordOption {
	return func(c *recordConfig) {
		if c.about == nil {
			c.about = map[string]string{}
		}
		c.about[key] = id
	}
}

// withAbout is diff with cfg's About keys added.
func withAbout(diff jsontext.Value, about map[string]string) (jsontext.Value, error) {
	fields := map[string]jsontext.Value{}
	if err := json.Unmarshal(diff, &fields); err != nil {
		return nil, fmt.Errorf("activity: diff is not an object: %w", err)
	}
	for key, id := range about {
		quoted, err := json.Marshal(id)
		if err != nil {
			// coverage:ignore reason: a string always marshals
			return nil, fmt.Errorf("activity: marshal %s: %w", key, err)
		}
		fields[key] = quoted
	}
	out, err := json.Marshal(fields, json.Deterministic(true))
	if err != nil {
		// coverage:ignore reason: a map of already-valid JSON values always marshals
		return nil, fmt.Errorf("activity: marshal diff: %w", err)
	}
	return out, nil
}

// ScopedTo widens app.current_practice_id to practiceID inside Record
// itself, as its last statement before the INSERT -- for a write site
// that runs outside staffauth.Middleware (a Client-portal or
// unauthenticated-token path) and so needs the widening to pass
// activity's single RLS policy (activity_practice_visibility,
// 00051_activity_log.sql), which compares only against
// app.current_practice_id. ADR-0022's "fourth event table" section names
// exactly this trap. Folding the set_config into Record, after e's
// arguments are already assembled and immediately before the insert,
// means no statement can land between the widening and the write it
// exists for -- there is no before-ordering for a caller to get wrong or
// have to comment about. set_config's third argument is still
// transaction-scoped, though: the widening outlives this call, so a
// scoped Record must still be the last RLS-gated statement its caller
// runs on tx before Commit. Mirrors payments.resolveInvoiceForEvent's
// own set_config, which stays separate because it deliberately scopes
// more than one statement on that webhook path.
func ScopedTo(practiceID string) RecordOption {
	return func(c *recordConfig) { c.widenToPractice = practiceID }
}

// RecordPracticeChange writes the row for a Staff member changing a fact
// about practiceID itself, with diff marshaled as the row's Diff.
func RecordPracticeChange(ctx context.Context, tx *sql.Tx, practiceID, staffID, action string, diff any) error {
	diffJSON, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: a diff struct callers pass always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("activity: marshal %s diff: %w", action, err)
	}
	return Record(ctx, tx, Entry{
		PracticeID:  practiceID,
		SubjectKind: SubjectPractice,
		SubjectID:   practiceID,
		Action:      action,
		Diff:        diffJSON,
		Actor:       StaffActor(staffID),
	})
}

// Record writes one row of e's history, in the caller's own transaction
// so the record and the change it describes either both land or neither
// does -- CLAUDE.md's audit-trail expectation, answered where the change
// happens. Pass ScopedTo(practiceID) when tx has no per-request
// app.current_practice_id already set (see ScopedTo's own doc comment);
// every other caller passes no options.
func Record(ctx context.Context, tx *sql.Tx, e Entry, opts ...RecordOption) error {
	if err := checkDecided(e.SubjectKind, e.Action); err != nil {
		return err
	}
	var cfg recordConfig
	for _, opt := range opts {
		opt(&cfg)
	}

	if cfg.id != "" {
		e.ID = cfg.id
	}
	if !cfg.at.IsZero() {
		e.CreatedAt = cfg.at
	}

	var staffID, clientID, supportPersonID sql.NullString
	switch e.Actor.Kind {
	case ActorStaff:
		staffID = sql.NullString{String: e.Actor.StaffID, Valid: true}
	case ActorClient:
		clientID = sql.NullString{String: e.Actor.ClientID, Valid: true}
	case ActorSupportPerson:
		supportPersonID = sql.NullString{String: e.Actor.SupportPersonID, Valid: true}
	case ActorSystem, ActorOperator:
	}

	diff := e.Diff
	if diff == nil {
		diff = jsontext.Value("{}")
	}
	if len(cfg.about) > 0 {
		var err error
		if diff, err = withAbout(diff, cfg.about); err != nil {
			return err
		}
	}

	if err := checkTargetNamed(e.SubjectKind, e.Action, diff); err != nil {
		return err
	}

	if received := devicetime.Received(ctx); received != nil && e.CreatedAt.IsZero() {
		e.CreatedAt = *received
	}
	var createdAt sql.NullTime
	if !e.CreatedAt.IsZero() {
		createdAt = sql.NullTime{Time: e.CreatedAt, Valid: true}
	}

	if e.Actor.Kind == ActorOperator {
		if _, err := tx.ExecContext(ctx,
			`SELECT record_operator_activity($1, $2, $3, $4, $5, $6, $7)`,
			e.PracticeID, e.SubjectKind, e.SubjectID, e.Action, []byte(diff), e.Actor.OperatorActID, createdAt,
		); err != nil {
			return fmt.Errorf("activity: record operator act: %w", err)
		}
		return nil
	}

	if cfg.widenToPractice != "" {
		if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, cfg.widenToPractice); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("activity: scope to practice: %w", err)
		}
	}

	_, err := tx.ExecContext(ctx,
		`INSERT INTO activity
		     (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, actor_client_id, created_at, id, actor_support_person_id, written_on_device_at)
		 VALUES ($1, $2, $3, $4, $5, $6::activity_actor_kind, $7, $8, coalesce($9, now()), coalesce(NULLIF($10, '')::uuid, gen_random_uuid()), $11, $12)`,
		e.PracticeID, e.SubjectKind, e.SubjectID, e.Action, []byte(diff), string(e.Actor.Kind), staffID, clientID, createdAt, e.ID, supportPersonID, devicetime.From(ctx),
	)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("activity: record: %w", err)
	}
	return nil
}
