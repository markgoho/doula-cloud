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
type HeldResponse struct {
	header http.Header
	status int
	body   bytes.Buffer
	// sent is the writer the response was released to, and rest what the
	// handler asked to write after that.
	sent http.ResponseWriter
	rest func()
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

// Write holds the body, until Release. What AfterRelease's function writes
// goes straight to the caller.
func (h *HeldResponse) Write(b []byte) (int, error) {
	if h.sent != nil {
		return h.sent.Write(b) //nolint:wrapcheck // implements http.ResponseWriter
	}
	return h.body.Write(b) //nolint:wrapcheck // implements http.ResponseWriter; bytes.Buffer never fails
}

// Refused reports whether the handler answered with an error status, a
// response that serves no record, so a failed commit changes nothing the
// caller was told.
func (h *HeldResponse) Refused() bool { return h.status >= http.StatusBadRequest }

// Failed reports whether the handler answered that the server is at fault.
func (h *HeldResponse) Failed() bool { return h.status >= http.StatusInternalServerError }

// Release sends the held response to w. Call it only after the commit.
func (h *HeldResponse) Release(w http.ResponseWriter) {
	dst := w.Header()
	clear(dst)
	maps.Copy(dst, h.header)
	w.WriteHeader(h.status)
	_, _ = w.Write(h.body.Bytes())
	if h.rest == nil {
		return
	}
	h.sent = w
	h.body = bytes.Buffer{}
	h.rest()
}

// AfterRelease runs rest once the response held over w has been sent, so a
// body too large to hold in memory can follow it. By then the transaction has
// committed: rest may write to w, and may not use the transaction. A response
// that is never released never runs it. Over a writer that holds nothing, rest
// runs at once.
func AfterRelease(w http.ResponseWriter, rest func()) {
	for inner := w; ; {
		if held, ok := inner.(*HeldResponse); ok {
			held.rest = rest
			return
		}
		wrapper, ok := inner.(interface{ Unwrap() http.ResponseWriter })
		if !ok {
			rest()
			return
		}
		inner = wrapper.Unwrap()
	}
}
