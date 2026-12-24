// Package requestlink holds the setting that turns a Practice's request
// link on and off (#3174, ADR-0070): doula.cloud/p/<slug>/request, a page
// a Practice puts on her own website.
//
// It is off until an Owner or an Admin turns it on. This package owns that switch and
// the state of the page behind it, and stops there: accepting a request is
// the public endpoint's, and serving the page is the site's.
package requestlink

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"doula-cloud/api/internal/website"
)

// State is what a Practice's request link reads as.
type State string

// The states a Practice's request link reads as. StateOff is the answer
// for a link that is off and for a Practice in its deletion window; the
// other three are the page states 00049 defines, and only an affirmative
// probe says StateLive.
const (
	StateOff     State = "off"
	StatePending State = "pending"
	StateLive    State = "live"
	StateFailed  State = "failed"
)

// LinkText is the words of the anchor a Practice pastes. It is her call to
// action and she may change it (ADR-0070), so it is a suggestion and no
// keyword anchor.
const LinkText = "Request a consultation"

// MsgEnabledNeeded is the refusal for a body that does not say which way
// to turn the link.
const MsgEnabledNeeded = "Say whether the request link is on or off"

// Request is the whole body of the switch. A pointer, so a body that
// leaves the field out is refused and is not read as "off".
type Request struct {
	Enabled *bool `json:"enabled"`
}

// Response is what a Practice's request link reads as.
//
// Enabled is the effective answer: false for a Practice in its deletion
// window whatever the row holds. LinkURL and Snippet are set only while
// State is StateLive, so a screen cannot offer an address nothing has
// confirmed.
type Response struct {
	Enabled bool  `json:"enabled"`
	State   State `json:"state"`
	// PageCheckedAt is when a probe last ran, RFC 3339, or empty.
	PageCheckedAt string `json:"pageCheckedAt"`
	// PageCheckDetail is why the last probe failed, in a few words.
	PageCheckDetail string `json:"pageCheckDetail"`
	LinkURL         string `json:"linkUrl"`
	Snippet         string `json:"snippet"`
	// UpdatedBy and UpdatedAt are who last turned it on or off, and when.
	// Empty when nobody has.
	UpdatedBy string `json:"updatedBy"`
	UpdatedAt string `json:"updatedAt"`
	// ForTesting is practices.for_testing (#3401). A Practice for testing
	// has no request page on the site (#3351), so no probe ever finds one:
	// the link is never live and carries no address, but a request sent to
	// the API still arrives.
	ForTesting bool `json:"forTesting"`
}

// URL is the public address of a Practice's request page.
func URL(slug string) string {
	return website.SiteBaseURL + "/p/" + slug + "/request"
}

// Snippet is the anchor a Practice pastes onto her own website. No utm
// tags and no keyword anchor (ADR-0070).
func Snippet(slug string) string {
	return `<a href="` + URL(slug) + `">` + LinkText + `</a>`
}

// Read returns what the Practice's request link reads as. A Practice with
// no row, or in its deletion window, reads as off.
//
// "In its deletion window" is practices.standing other than 'active', the
// one derivation 00172 names. The public endpoint (#3175) and the probe
// apply the same predicate, so the three cannot disagree about whether the
// link is on.
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Response, error) {
	var (
		enabled     sql.NullBool
		pageState   sql.NullString
		checkedAt   sql.NullTime
		checkDetail sql.NullString
		slug        sql.NullString
		isActive    bool
		forTesting  bool
	)
	err := tx.QueryRowContext(ctx,
		`SELECT l.enabled, l.page_state, l.page_checked_at, l.page_check_detail, p.slug, p.standing = 'active', p.for_testing
		   FROM practices p
		   LEFT JOIN practice_request_links l ON l.practice_id = p.id
		  WHERE p.id = $1`, practiceID,
	).Scan(&enabled, &pageState, &checkedAt, &checkDetail, &slug, &isActive, &forTesting)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Response{}, fmt.Errorf("requestlink: read: %w", err)
	}

	resp := Response{State: StateOff, ForTesting: forTesting}
	if enabled.Bool && isActive {
		resp.Enabled = true
		resp.State = State(pageState.String)
		resp.PageCheckedAt = website.FormatUpdatedAt(checkedAt.Time, checkedAt.Valid)
		resp.PageCheckDetail = checkDetail.String
		if resp.State == StateLive && !forTesting {
			resp.LinkURL = URL(slug.String)
			resp.Snippet = Snippet(slug.String)
		}
	}

	var (
		actorName sql.NullString
		changedAt sql.NullTime
	)
	err = tx.QueryRowContext(ctx,
		`SELECT s.name, a.created_at
		   FROM activity a
		   LEFT JOIN staff s ON s.id = a.actor_staff_id
		  WHERE a.practice_id = $1 AND a.subject_kind = 'practice' AND a.subject_id = $1
		    AND a.action IN ('request_link_turned_on', 'request_link_turned_off')
		  ORDER BY a.created_at DESC, a.id DESC
		  LIMIT 1`, practiceID,
	).Scan(&actorName, &changedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Response{}, fmt.Errorf("requestlink: read latest change: %w", err)
	}
	resp.UpdatedBy = actorName.String
	resp.UpdatedAt = website.FormatUpdatedAt(changedAt.Time, changedAt.Valid)
	return resp, nil
}
