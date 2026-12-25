package export

import (
	"archive/zip"
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// writeReadme is the plain-text file issue #288 asks every archive to
// carry: the Practice, who ran the export, when, and what each other
// file holds. Written first, so it is the first thing a person sees
// when she opens the archive in a file manager that lists entries in
// the order they were written.
func writeReadme(ctx context.Context, tx *sql.Tx, zw *zip.Writer, practiceName, staffID string, now time.Time, entities []entity) error {
	var staffName string
	if err := tx.QueryRowContext(ctx, `SELECT name FROM staff WHERE id = $1`, staffID).Scan(&staffName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("read staff name: %w", err)
	}

	var b strings.Builder
	fmt.Fprintf(&b, "%s -- DoulaCloud data export\n\n", practiceName)
	fmt.Fprintf(&b, "Run by %s, %s.\n\n", staffName, now.Format("2006-01-02T15:04:05Z"))
	b.WriteString("Every .csv file is UTF-8 with a header row. Ids are included so the files join to each other.\n")
	b.WriteString("A blank cell means the column was empty (NULL), not that it was left out.\n")
	b.WriteString("A cell that starts with =, +, -, @, a tab or a carriage return carries one leading ' so a spreadsheet\n")
	b.WriteString("reads it as text, not a formula; drop that one ' to get the original. Plain negative numbers are left as they are.\n")
	b.WriteString("An Activity row whose diff reads as {\"v\":1,\"enc\":\"...\"} is sealed under a Client's own key,\n")
	b.WriteString("shredded on her erasure (ADR-0027). It is not decrypted in this export; the same entry reads in full\n")
	b.WriteString("on the work's own history screen for as long as she is not erased.\n\n")
	b.WriteString("Files in this archive:\n")
	for _, e := range entities {
		fmt.Fprintf(&b, "  %-30s %s\n", e.file, e.description)
	}
	b.WriteString("\nFolders in this archive, each there only when it holds something:\n")
	for _, f := range [][2]string{
		{signedContractDirectory, "Each signed Contract as a PDF, voided ones included, and each signed agreement to more hours. contract.csv and contract_added_hours.csv name them."},
		{messageFileDirectory, "Each file sent with a Message. message.csv names them."},
		{enrollmentFormDirectory, "Each signed form a Staff member uploaded for a payer enrollment. payer_enrollment_task.csv names them."},
		{claimFileDirectory, "Each file a payer returned about a Claim. claim_file.csv names them."},
		{pictureDirectory, "Each Staff member's picture. staff.csv names them."},
	} {
		fmt.Fprintf(&b, "  %-30s %s\n", f[0], f[1])
	}

	fw, err := zw.Create("README.txt")
	if err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("create readme: %w", err)
	}
	if _, err := fw.Write([]byte(b.String())); err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("write readme: %w", err)
	}
	return nil
}
