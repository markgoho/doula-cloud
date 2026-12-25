package authn

import (
	"bytes"
	"maps"
	"net/http"
)

// HeldResponse keeps a handler's status, headers and body back until the
// request's transaction has committed, so a response a caller received always
// has its writes, and their audit entries, behind it. It has no Flush: a
// handler's flush is a no-op, since nothing may leave before the commit.
//
// It is all in memory, so a handler with a large body to send registers the
// large part with AfterRelease.
type HeldResponse struct {
	header http.Header
	status int
	body   bytes.Buffer
	after  []func()
	// out is where a write goes once the response is released.
	out http.ResponseWriter
}

// Hold starts a HeldResponse over w. The handler sees w's headers as they are
// now, and changes only reach w through Release.
func Hold(w http.ResponseWriter) *HeldResponse {
	return &HeldResponse{header: w.Header().Clone(), status: http.StatusOK}
}

// Header returns the held headers.
func (h *HeldResponse) Header() http.Header { return h.header }

// WriteHeader holds the status.
func (h *HeldResponse) WriteHeader(status int) { h.status = status }

// Write holds the body, and passes it on once the response is released.
func (h *HeldResponse) Write(b []byte) (int, error) {
	if h.out != nil {
		return h.out.Write(b) //nolint:wrapcheck // implements http.ResponseWriter
	}
	return h.body.Write(b) //nolint:wrapcheck // implements http.ResponseWriter; bytes.Buffer never fails
}

// Refused reports whether the handler answered with an error status, a
// response that serves no record, so a failed commit changes nothing the
// caller was told.
func (h *HeldResponse) Refused() bool { return h.status >= http.StatusBadRequest }

// Failed reports whether the handler answered that the server is at fault.
func (h *HeldResponse) Failed() bool { return h.status >= http.StatusInternalServerError }

// AfterRelease runs rest once w's response has been released, for the part of
// a body too large to hold. What rest writes to w goes straight to the caller.
// The transaction has ended by then, so rest must not read the database. When
// w is not held, rest runs at once.
func AfterRelease(w http.ResponseWriter, rest func()) {
	for {
		switch rw := w.(type) {
		case *HeldResponse:
			rw.after = append(rw.after, rest)
			return
		case interface{ Unwrap() http.ResponseWriter }:
			w = rw.Unwrap()
		default:
			rest()
			return
		}
	}
}

// Release sends the held response to w, then runs what AfterRelease was given.
// Call it only after the commit.
func (h *HeldResponse) Release(w http.ResponseWriter) {
	dst := w.Header()
	clear(dst)
	maps.Copy(dst, h.header)
	w.WriteHeader(h.status)
	_, _ = w.Write(h.body.Bytes())
	h.body = bytes.Buffer{}
	h.out = w
	for _, rest := range h.after {
		rest()
	}
}
