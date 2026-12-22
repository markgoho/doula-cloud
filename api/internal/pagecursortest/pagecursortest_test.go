package pagecursortest_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"

	"github.com/google/uuid"
)

func TestRequireTimeAndID_AcceptsTheRowsOwn(t *testing.T) {
	at := time.Now().Add(-time.Hour)
	id := uuid.NewString()
	cursor := pagecursor.Encode(at, id)

	pagecursortest.RequireTimeAndID(t, &cursor, at, id)
	pagecursortest.RequireTimeAndID(t, &cursor, time.Time{}, id)
	pagecursortest.RequireTimeAndID(t, &cursor, at, "")
}

func TestRequireKeyed_AcceptsTheSamePosition(t *testing.T) {
	cursor := pagecursor.EncodeKeyed("name", []string{"a"}, "row-1")

	pagecursortest.RequireKeyed(t, &cursor, pagecursor.Keyed{Order: "name", Keys: []string{"a"}, ID: "row-1"})
}
