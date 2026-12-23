package pagecursor

import (
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
)

// RefuseInURL refuses a GET that carries a cursor, for a list whose cursor
// can hold a person's data: a URL is written to the request log (#4011).
// listRoute is the POST that takes the cursor in its body. It reports whether
// it answered.
func RefuseInURL(w http.ResponseWriter, r *http.Request, listRoute string) bool {
	if r.URL.Query().Get("cursor") == "" {
		return false
	}
	apierr.Write(w, http.StatusBadRequest, apierr.CodeCursorInURL, "Send the cursor in a POST to "+listRoute+", not in the address.", nil)
	return true
}

// ListRequest is the body of a list POST that takes nothing but a cursor.
type ListRequest struct {
	Cursor string `json:"cursor"`
}

// FromBody reads the cursor from a ListRequest body, "" for the first page.
// A body that does not decode is answered here and reported as ok=false.
func FromBody(w http.ResponseWriter, r *http.Request) (cursor string, ok bool) {
	var req ListRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return "", false
	}
	return req.Cursor, true
}

// jscpd:ignore-start -- Fetch and FetchFrom differ only in where the cursor is read from

// FetchFrom is Fetch for a cursor the caller already read, from a request
// body.
func FetchFrom[T any](
	w http.ResponseWriter,
	cursor, message string,
	size int,
	fetch func(after *Cursor) ([]T, error),
	key func(T) (time.Time, string),
) (page Page[T], ok bool) {
	return fetchPage(w, cursor, message, Decode, fetch, func(items []T) Page[T] {
		items, next, hasMore := Cut(items, size, key)
		return Page[T]{Items: items, Next: next, HasMore: hasMore}
	})
}

// jscpd:ignore-end
