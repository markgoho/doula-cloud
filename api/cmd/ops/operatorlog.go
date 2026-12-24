package main

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/pagecursor"
)

const operatorLogPageSize = 50

// It shows names only, so it writes no read row.
func operatorLog(db *sql.DB) apierr.Endpoint[opsapi.LogPage] {
	return apierr.Respond(func(w apierr.Reply[opsapi.LogPage], r *http.Request) {
		afterAt, afterID, ok := listCursor(w, r)
		if !ok {
			return
		}
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		page, err := readLogPage(r.Context(), tx, afterAt, afterID)
		if err == nil {
			err = nameSubjects(r.Context(), tx, page.Items)
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, page)
	})
}

func readLogPage(ctx context.Context, tx *sql.Tx, afterAt, afterID any) (opsapi.LogPage, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT a.id, a.created_at, o.name, a.action, a.subject_kind, a.subject_id, a.details,
		        a.connector_key_id IS NOT NULL
		   FROM operator_acts a
		   JOIN operators o ON o.id = a.operator_id
		  WHERE $1::timestamptz IS NULL OR (a.created_at, a.id) < ($1, $2::uuid)
		  ORDER BY a.created_at DESC, a.id DESC
		  LIMIT $3`, afterAt, afterID, operatorLogPageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.LogPage{}, fmt.Errorf("read operator log: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := opsapi.LogPage{Items: []opsapi.LogRow{}}
	for rows.Next() {
		var row opsapi.LogRow
		var kind, subjectID sql.NullString
		var raw jsontext.Value
		if err := rows.Scan(&row.ID, &row.At, &row.Operator, &row.Action, &kind, &subjectID, &raw, &row.ThroughConnector); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return opsapi.LogPage{}, fmt.Errorf("scan operator log: %w", err)
		}
		details, err := opsapi.DecodeDetails(row.Action, raw)
		if err != nil {
			return opsapi.LogPage{}, fmt.Errorf("read operator log: %w", err)
		}
		if refund, ok := details.(opsapi.RefundDetails); ok {
			refund.RequestedBy = &opsapi.LogOwner{ID: refund.RequestedByStaffID}
			details = refund
		}
		row.Details = details
		if kind.Valid {
			row.Subject = &opsapi.LogSubject{Kind: opsapi.SubjectKind(kind.String), ID: subjectID.String}
		}
		page.Items = append(page.Items, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.LogPage{}, fmt.Errorf("read operator log: %w", err)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, operatorLogPageSize, func(v opsapi.LogRow) (time.Time, string) { return v.At, v.ID })
	return page, nil
}

type nameKey struct {
	kind opsapi.SubjectKind
	id   string
}

type subjectName struct {
	name    *string
	deleted bool
}

func nameSubjects(ctx context.Context, tx *sql.Tx, items []opsapi.LogRow) error {
	practiceIDs, staffIDs := []string{}, []string{}
	for _, row := range items {
		if row.Subject != nil && row.Subject.Kind == opsapi.SubjectPractice {
			practiceIDs = append(practiceIDs, row.Subject.ID)
		}
		if row.Subject != nil && row.Subject.Kind == opsapi.SubjectStaff {
			staffIDs = append(staffIDs, row.Subject.ID)
		}
		if refund, ok := row.Details.(opsapi.RefundDetails); ok && refund.RequestedBy != nil {
			staffIDs = append(staffIDs, refund.RequestedBy.ID)
		}
	}
	rows, err := tx.QueryContext(ctx, `SELECT kind, id, name, deleted FROM ops_operator_log_names($1, $2)`,
		practiceIDs, staffIDs)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("name operator log subjects: %w", err)
	}
	defer func() { _ = rows.Close() }()
	names := map[nameKey]subjectName{}
	for rows.Next() {
		var key nameKey
		var n subjectName
		if err := rows.Scan(&key.kind, &key.id, &n.name, &n.deleted); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return fmt.Errorf("scan operator log subject: %w", err)
		}
		names[key] = n
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("name operator log subjects: %w", err)
	}
	for _, row := range items {
		if row.Subject != nil {
			n := names[nameKey{row.Subject.Kind, row.Subject.ID}]
			row.Subject.Name, row.Subject.Deleted = n.name, n.deleted
		}
		if refund, ok := row.Details.(opsapi.RefundDetails); ok && refund.RequestedBy != nil {
			refund.RequestedBy.Name = names[nameKey{opsapi.SubjectStaff, refund.RequestedBy.ID}].name
		}
	}
	return nil
}
