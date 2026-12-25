package message

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/portalpicture"
	"doula-cloud/api/internal/staffauth"
)

// pageSize is the fixed number of Messages returned per page -- no
// caller-supplied limit, keeping the query parameter surface small; a
// fixed size is enough for "paginated" to be true.
const pageSize = 30

// Message is one Message in a thread. Body and the attachment fields are
// scanned via COALESCE into zero values rather than sql.NullString/Int64:
// the schema (00008_messaging.sql) allows a NULL body for an
// attachment-only row and NULL attachment_* columns for a text-only row,
// and the "all or nothing" CHECK constraint means AttachmentFilename == ""
// is an unambiguous "no attachment" signal for the frontend, with no need
// for a pointer/NullString the API layer has no other use for.
// AttachmentContentType/AttachmentFilename are omitted from the JSON
// response when empty (no attachment) so existing text-only consumers see
// no shape change, per docs/api-design.md's additive-only rule.
type Message struct {
	MessageID             string     `json:"messageId"`
	SenderType            SenderType `json:"senderType"`
	SenderID              string     `json:"senderId"`
	SenderName            string     `json:"senderName"`
	Body                  string     `json:"body"`
	AttachmentContentType string     `json:"attachmentContentType,omitempty"`
	AttachmentFilename    string     `json:"attachmentFilename,omitempty"`
	CreatedAt             time.Time  `json:"createdAt"`
	// WrittenAt is when a Staff member wrote it with no signal, by their
	// device's clock (#1933). A Staff read only.
	WrittenAt *time.Time `json:"writtenAt,omitempty"`
	// SenderPicture is the version of a Staff sender's picture, set only on a
	// Client's read and only where portalpicture lets her read it (#3700).
	SenderPicture string `json:"senderPicture,omitempty"`
	// SenderColor is the color the Practice picked for a Staff sender, set
	// only on a Client's read; a Staff read has it from the session (#4589).
	SenderColor doulacolor.Color `json:"senderColor,omitempty"`
	// SupportPersonID is set when the Client's Support Person wrote it
	// (ADR-0083). SenderName is then their name; SenderType and SenderID
	// stay the Client's, whose side of the thread it is.
	SupportPersonID string `json:"supportPersonId,omitempty"`
}

// ListResponse is the standard cursor-pagination envelope from
// docs/api-design.md section 4.
type ListResponse struct {
	Items      []Message `json:"items"`
	NextCursor *string   `json:"nextCursor,omitempty"`
	HasMore    bool      `json:"hasMore"`
}

// ListHandler lists a thread's Messages, newest first, cursor-paginated.
// Newest-first (rather than oldest-first) so the first page a Staff member
// loads is the most recent activity, not the start of a possibly long-running
// Engagement; the frontend reverses for display. Narrowed by ADR-0008's
// attachment rule for a contractor Doula, same as engagement.ListHandler.
// Must be mounted behind staffauth.Middleware.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		// activity.DepartedStaffName is the Staff-side reader's own
		// fallback (#1322): a Staff reader who sees "a former colleague"
		// elsewhere (activitypage, oncall, the Engagement's own Activity
		// ledger) now sees the same word here, instead of an empty
		// senderName, for a sender whose Membership has ended (see
		// listMessages' own doc comment).
		writeThreadPage(w, r, c.Tx, c.EngagementID, activity.DepartedStaffName, false)
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// writeThreadPage answers one page of an Engagement's thread, newest
// first, for the cursor in the request. departedStaffName is what a
// sender whose Membership has ended reads as to this reader.
func writeThreadPage(w apierr.Reply[ListResponse], r *http.Request, tx *sql.Tx, engagementID, departedStaffName string, forClient bool) {
	after, ok := pagecursor.FromQuery(w, r, decodeCursor, "This page of the list can't be found. Load the list again.")
	if !ok {
		return
	}

	items, hasMore, err := listMessages(r.Context(), tx, engagementID, after, departedStaffName, forClient)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	resp := ListResponse{Items: items, HasMore: hasMore}
	if hasMore {
		next := encodeCursor(items[len(items)-1].CreatedAt, items[len(items)-1].MessageID)
		resp.NextCursor = &next
	}

	w.JSON(http.StatusOK, resp)
}

// listMessagesQuery builds the read of a page, the first or the one after a
// cursor: the column list and JOINs are the same, only the cursor's WHERE
// clause and the LIMIT and now placeholders move. sender_type is bound as
// $1/$2 rather than a literal 'staff'/'client' in the JOIN condition, so
// senderTypeStaff and senderTypeClient (context.go) are the single source of
// truth for those values across this package. A Client's read adds the
// sender's picture version where portalpicture's rule, the one the
// picture's own route holds, lets her read it, with the instant as the last
// placeholder; a Staff read carries none.
func listMessagesQuery(isAfter, forClient bool) string {
	limit, now := 4, 5
	where := "m.engagement_id = $3"
	if isAfter {
		limit, now = 6, 7
		where += " AND (m.created_at, m.id) < ($4, $5)"
	}
	picture, color, written := "''", "''", "m.written_on_device_at"
	if forClient {
		picture = fmt.Sprintf("CASE WHEN %s THEN COALESCE(s.picture_version::text, '') ELSE '' END",
			portalpicture.ReadableBy("s.id", "m.engagement_id", fmt.Sprintf("$%d", now)))
		color = "doula_color_on_engagement(s.id, m.engagement_id)"
		written = "NULL::timestamptz"
	}
	return fmt.Sprintf(`SELECT m.id, m.sender_type, m.sender_id,
		s.name, c.given_name, c.preferred_name, COALESCE(m.body, ''),
		COALESCE(m.attachment_content_type, ''), COALESCE(m.attachment_filename, ''), m.created_at,
		%s, %s, m.support_person_id::text, support_person_name(m.support_person_id), %s
	FROM messages m
	LEFT JOIN staff s ON s.id = m.sender_id AND m.sender_type = $1
	LEFT JOIN clients c ON c.id = m.sender_id AND m.sender_type = $2
	WHERE %s
	ORDER BY m.created_at DESC, m.id DESC LIMIT $%d`, picture, color, written, where, limit)
}

// listMessages fetches one page of Messages under engagementID, filtered
// explicitly on top of the RLS scoping staffauth.Middleware already set
// up on tx -- the app layer's own filter, so a bug in either one alone
// can't leak rows. sender_id has no FK (it's polymorphic across staff and
// clients), so sender name resolution needs two LEFT JOINs gated on
// sender_type rather than visit.listVisits' own single LEFT JOIN.
//
// unresolvedStaffSenderName is what a Staff sender's row renders as when
// the LEFT JOIN above finds no row. staff_practice_visibility (00002)
// reaches a staff row only through a live practice_memberships row, and
// both a plain departure and ADR-0033's login deletion delete that row.
// For a Staff-facing caller, 00116's
// staff_visible_to_own_practice_membership_history reaches her again
// through the 'removed' Membership event every removal path writes --
// unless her row is redacted, so only a login deletion lands here.
// TestListHandler_SenderWhoPlainlyLeftStillNamesHer and
// TestListHandler_SenderWhoDeletedHerLoginShowsAFormerColleague
// (handlers_test.go) hold both halves, and
// TestRemoveMembershipHandler_LeavesHerNamedInThreadAndSchedule
// (departure_test.go) drives the real removal route (#1455). For a
// Client-facing caller 00111's client_portal_sees_staff policy
// separately refuses a Doula who deleted her own login rather than
// reaching her redacted row. ListHandler (Staff-facing) passes
// activity.DepartedStaffName (#1322) -- before that fix the same branch
// produced "", not the redacted "Deleted Staff Member" #1198 assumed.
// ClientListHandler (#1198) passes activity.StaffActorDisplayName, the
// same word listPortalVisits already stands in with for the identical
// gap on the Client-portal side.
func listMessages(ctx context.Context, tx *sql.Tx, engagementID string, after *messageCursor, unresolvedStaffSenderName string, forClient bool) ([]Message, bool, error) {
	items, err := queryMessages(ctx, tx, engagementID, after, unresolvedStaffSenderName, pageSize+1, forClient)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, false, err
	}
	items, hasMore := pagecursor.Trim(items, pageSize)
	return items, hasMore, nil
}

// ClientLatest is the newest Message on her own Engagement's thread, for
// the one line the portal's "Your care" page quotes (#2007); found is
// false when nobody has written yet. The same read and the same names as
// ClientListHandler's first row, so the hub and the thread cannot name a
// sender two ways. tx must be a Client-portal transaction.
func ClientLatest(ctx context.Context, tx *sql.Tx, engagementID string) (latest Message, found bool, err error) {
	items, err := queryMessages(ctx, tx, engagementID, nil, activity.StaffActorDisplayName, 1, true)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Message{}, false, err
	}
	if len(items) == 0 {
		return Message{}, false, nil
	}
	return items[0], true, nil
}

// queryMessages is listMessages' read with the row count the caller
// asks for: a page and its one-row lookahead, or ClientLatest's one.
func queryMessages(ctx context.Context, tx *sql.Tx, engagementID string, after *messageCursor, unresolvedStaffSenderName string, limit int, forClient bool) ([]Message, error) {
	args := []any{senderTypeStaff, senderTypeClient, engagementID}
	if after != nil {
		args = append(args, after.createdAt, after.messageID)
	}
	args = append(args, limit)
	if forClient {
		args = append(args, clock.Now(ctx))
	}
	rows, err := tx.QueryContext(ctx, listMessagesQuery(after != nil, forClient), args...)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("message: list messages: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []Message{}
	for rows.Next() {
		var it Message
		var staffName, clientGivenName, clientPreferredName, supportPersonID, supportPersonName sql.NullString
		if err := rows.Scan(&it.MessageID, &it.SenderType, &it.SenderID,
			&staffName, &clientGivenName, &clientPreferredName, &it.Body,
			&it.AttachmentContentType, &it.AttachmentFilename, &it.CreatedAt, &it.SenderPicture, &it.SenderColor,
			&supportPersonID, &supportPersonName, &it.WrittenAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("message: scan message row: %w", err)
		}
		switch {
		case staffName.Valid:
			it.SenderName = staffName.String
		case it.SenderType == senderTypeStaff:
			it.SenderName = unresolvedStaffSenderName
		case supportPersonID.Valid:
			it.SupportPersonID = supportPersonID.String
			it.SenderName = supportPersonName.String
		default:
			it.SenderName = personname.Preferred(clientGivenName.String, clientPreferredName.String)
		}
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("message: iterate message rows: %w", err)
	}

	return items, nil
}

// messageCursor is a page boundary: the (created_at, id) tuple of the
// last Message on the previous page, matching the DESC tiebreak
// listMessages orders by.
type messageCursor struct {
	createdAt time.Time
	messageID string
}

// encodeCursor packs a cursor as opaque base64 so callers never construct
// one by hand. The packing is pagecursor's, shared with offer and
// payments.
func encodeCursor(createdAt time.Time, messageID string) string {
	return pagecursor.Encode(createdAt, messageID)
}

// decodeCursor reverses encodeCursor, rejecting anything malformed rather
// than letting a bad cursor silently return the wrong page.
func decodeCursor(s string) (messageCursor, error) {
	c, err := pagecursor.Decode(s)
	if err != nil {
		return messageCursor{}, fmt.Errorf("message: decode cursor: %w", err)
	}
	return messageCursor{createdAt: c.At, messageID: c.ID}, nil
}
