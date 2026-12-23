package client

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

const (
	sealedReadsPageSize = 30

	msgUnknownSealedField = "Choose a field from the list"
)

// SealedRead is one read of a Client's sealed values: who, when, where in the
// product and which fields, never the values. ReaderStaffID is absent where
// DoulaCloud itself read them to send a Claim. A read in an Activity list
// stands for that reader's whole day.
type SealedRead struct {
	ID            string             `json:"id"`
	At            time.Time          `json:"at"`
	ReaderName    string             `json:"readerName"`
	ReaderStaffID string             `json:"readerStaffId,omitempty"`
	Source        sealedread.Source  `json:"source"`
	Fields        []sealedread.Field `json:"fields"`
	EngagementID  *string            `json:"engagementId,omitempty"`
	ClaimID       *string            `json:"claimId,omitempty"`
}

// SealedReadsPage is one page of a Client's sealed reads, newest first.
type SealedReadsPage struct {
	Items      []SealedRead `json:"items"`
	NextCursor *string      `json:"nextCursor,omitempty"`
	HasMore    bool         `json:"hasMore"`
}

// SealedReadsHandler answers an Owner who read this Client's sealed values and
// when, with ?field= for one field. It answers for an erased Client too, and
// for the records joined into this one. Must be mounted behind
// staffauth.Middleware.
func SealedReadsHandler() apierr.Endpoint[SealedReadsPage] {
	return staffauth.HandlerOf(func(w apierr.Reply[SealedReadsPage], r *http.Request, c staffauth.Call) {
		field := sealedread.Field(r.URL.Query().Get("field"))
		if field != "" && !slices.Contains(sealedread.Fields(), field) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "field", msgUnknownSealedField)
			return
		}
		after, ok := pagecursor.FromQuery(w, r, decodeNotesCursor, pagecursor.MsgInvalidCursor)
		if !ok {
			return
		}
		page, err := readSealedReads(r.Context(), c, field, after)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, page)
	}, staffauth.Client())
}

func readSealedReads(ctx context.Context, c staffauth.Call, field sealedread.Field, after *pagecursor.Cursor) (SealedReadsPage, error) {
	absorbed, err := AbsorbedRecords(ctx, c.Tx, []string{c.ClientID})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SealedReadsPage{}, err
	}
	var at sql.NullTime
	id := maxUUID
	if after != nil {
		at, id = sql.NullTime{Time: after.At, Valid: true}, after.ID
	}
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT s.id::text, s.read_at, CASE WHEN s.staff_id IS NULL THEN $6 ELSE COALESCE(st.name, $7) END, COALESCE(s.staff_id::text, ''),
		        s.source, array_to_string(s.fields, ','), s.engagement_id::text, s.claim_id::text
		   FROM sealed_reads s LEFT JOIN staff st ON st.id = s.staff_id
		  WHERE s.client_id = ANY($1::uuid[]) AND ($2 = '' OR $2 = ANY(s.fields))
		    AND (s.read_at, s.id) < (COALESCE($3::timestamptz, 'infinity'), $4::uuid)
		  ORDER BY s.read_at DESC, s.id DESC LIMIT $5`,
		append([]string{c.ClientID}, absorbed[c.ClientID]...), string(field), at, id, sealedReadsPageSize+1, activity.SystemActorName, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SealedReadsPage{}, fmt.Errorf("client: read sealed reads: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := SealedReadsPage{Items: []SealedRead{}}
	for rows.Next() {
		var s SealedRead
		var fields string
		if err := rows.Scan(&s.ID, &s.At, &s.ReaderName, &s.ReaderStaffID, &s.Source, &fields, &s.EngagementID, &s.ClaimID); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return SealedReadsPage{}, fmt.Errorf("client: scan sealed read: %w", err)
		}
		for name := range strings.SplitSeq(fields, ",") {
			s.Fields = append(s.Fields, sealedread.Field(name))
		}
		page.Items = append(page.Items, s)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return SealedReadsPage{}, fmt.Errorf("client: iterate sealed reads: %w", err)
	}
	page.Items, page.HasMore = pagecursor.Trim(page.Items, sealedReadsPageSize)
	if page.HasMore {
		last := page.Items[len(page.Items)-1]
		next := pagecursor.Encode(last.At, last.ID)
		page.NextCursor = &next
	}
	return page, nil
}
