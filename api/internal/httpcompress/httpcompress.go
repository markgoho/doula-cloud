// Package httpcompress negotiates and applies brotli or gzip: Middleware for
// the JSON a service answers with (#3742), and AcceptedEncoding and Encode for
// the files staticweb serves.
package httpcompress

import (
	"bytes"
	"compress/gzip"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"github.com/andybalholm/brotli"
)

// MinBytes is the smallest body worth compressing.
const MinBytes = 1024

const (
	brotliLevel  = 5
	encodingBr   = "br"
	encodingGzip = "gzip"
)

type encoder interface {
	io.WriteCloser
	Flush() error
	Reset(w io.Writer)
}

var encoders = map[string]*sync.Pool{
	encodingBr:   {New: func() any { return brotli.NewWriterLevel(io.Discard, brotliLevel) }},
	encodingGzip: {New: func() any { return gzip.NewWriter(io.Discard) }},
}

func newEncoder(encoding string, w io.Writer) encoder {
	enc := encoders[encoding].Get().(encoder)
	enc.Reset(w)
	return enc
}

func closeEncoder(encoding string, enc encoder) {
	_ = enc.Close()
	enc.Reset(io.Discard)
	encoders[encoding].Put(enc)
}

// AcceptedEncoding is the encoding to answer r with, brotli before gzip, or ""
// when r accepts neither.
func AcceptedEncoding(r *http.Request) string {
	accepted := map[string]bool{}
	for part := range strings.SplitSeq(r.Header.Get("Accept-Encoding"), ",") {
		token, params, _ := strings.Cut(part, ";")
		if _, q, found := strings.Cut(strings.ReplaceAll(params, " ", ""), "q="); found {
			if weight, err := strconv.ParseFloat(q, 64); err == nil && weight == 0 {
				continue
			}
		}
		accepted[strings.ToLower(strings.TrimSpace(token))] = true
	}
	for _, encoding := range []string{encodingBr, encodingGzip} {
		if accepted[encoding] {
			return encoding
		}
	}
	return ""
}

// Encode is data in encoding, which AcceptedEncoding returned.
func Encode(encoding string, data []byte) []byte {
	var buf bytes.Buffer
	enc := newEncoder(encoding, &buf)
	_, _ = enc.Write(data)
	closeEncoder(encoding, enc)
	return buf.Bytes()
}

// Middleware compresses a JSON response of MinBytes or more. Every other
// response, a file or a stream among them, passes through untouched. It is
// mounted outside idempotency.Wrap, so a stored body is never a compressed one.
func Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cw := &writer{ResponseWriter: w, r: r}
		next.ServeHTTP(cw, r)
		// Not deferred: a handler that panicked must not have its held body sent.
		cw.finish()
	})
}

// writer holds an eligible response's status and first bytes until there are
// MinBytes of them, the handler flushes, or the handler returns.
type writer struct {
	http.ResponseWriter
	r        *http.Request
	status   int
	held     []byte
	passing  bool
	encoding string
	enc      encoder
}

// Unwrap is what http.ResponseController reaches the connection through.
func (w *writer) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *writer) WriteHeader(status int) {
	switch {
	case w.passing, status < http.StatusOK:
		w.ResponseWriter.WriteHeader(status)
	case w.status == 0:
		w.status = status
		if !w.eligible() {
			w.pass()
		}
	}
}

func (w *writer) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	if !w.passing && w.enc == nil {
		if len(w.held)+len(b) < MinBytes {
			w.held = append(w.held, b...)
			return len(b), nil
		}
		w.compress()
	}
	if w.enc != nil {
		return w.enc.Write(b) //nolint:wrapcheck // implements http.ResponseWriter; callers expect the raw error
	}
	return w.ResponseWriter.Write(b) //nolint:wrapcheck // implements http.ResponseWriter; callers expect the raw net/http error, not a wrapped one
}

// Flush sends what is held as it is: a handler that flushes before MinBytes is
// streaming.
func (w *writer) Flush() {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	if w.enc != nil {
		_ = w.enc.Flush()
	} else if !w.passing {
		w.pass()
	}
	_ = http.NewResponseController(w.ResponseWriter).Flush()
}

// eligible reports whether the response may be compressed, and says Vary on
// every JSON response whose encoding the request's header could have changed.
func (w *writer) eligible() bool {
	h := w.Header()
	if !isJSON(h.Get("Content-Type")) || w.status == http.StatusNoContent || w.status == http.StatusNotModified {
		return false
	}
	for _, untouchable := range []string{"Content-Disposition", "Content-Encoding", "Content-Range"} {
		if h.Get(untouchable) != "" {
			return false
		}
	}
	h.Add("Vary", "Accept-Encoding")
	if w.r.Method == http.MethodHead || w.r.Header.Get("Range") != "" {
		return false
	}
	w.encoding = AcceptedEncoding(w.r)
	return w.encoding != ""
}

func isJSON(contentType string) bool {
	mediaType, _, err := mime.ParseMediaType(contentType)
	return err == nil && (mediaType == "application/json" || mediaType == "application/problem+json")
}

func (w *writer) pass() {
	w.passing = true
	w.ResponseWriter.WriteHeader(w.status)
	if len(w.held) > 0 {
		_, _ = w.ResponseWriter.Write(w.held)
	}
}

func (w *writer) compress() {
	h := w.Header()
	h.Del("Content-Length")
	h.Set("Content-Encoding", w.encoding)
	if etag := h.Get("ETag"); etag != "" && !strings.HasPrefix(etag, "W/") {
		h.Set("ETag", "W/"+etag)
	}
	w.ResponseWriter.WriteHeader(w.status)
	w.enc = newEncoder(w.encoding, w.ResponseWriter)
	_, _ = w.enc.Write(w.held)
}

func (w *writer) finish() {
	switch {
	case w.enc != nil:
		closeEncoder(w.encoding, w.enc)
	case w.status != 0 && !w.passing:
		w.pass()
	}
}
