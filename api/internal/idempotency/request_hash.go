package idempotency

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"hash"
	"io"
	"maps"
	"mime"
	"mime/multipart"
	"net/http"
	"slices"

	"doula-cloud/api/internal/apierr"
)

// maxFormBytes is the largest form a wrapped route takes: message's 10 MiB
// attachment and its 64 KiB of form around it.
const maxFormBytes = 10<<20 + 64<<10

// formMemoryBytes is how much of a form is held in memory; the rest of a
// file goes to a temporary file.
const formMemoryBytes = 1 << 20

var (
	errBodyTooLarge = errors.New("idempotency: body is over the limit")
	errFormParsed   = errors.New("idempotency: the body is a form that is already parsed")
)

// requestHash is the SHA-256 a key is bound to (#4179): the method, the
// path as sent, the query and the body. It leaves r for the handler to
// read as if untouched.
//
// An error means the body could not be hashed, because it is over the
// limit or cannot be read. The handler then meets the same body, or the
// same error, and gives its own refusal.
func requestHash(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	h := sha256.New()
	writeFields(h, r.Method, r.URL.EscapedPath(), r.URL.RawQuery)

	// A browser sends the same form again under a new random boundary, so
	// a form is hashed by its parts and never by its bytes.
	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err == nil && mediaType == "multipart/form-data" {
		if err := hashForm(h, w, r); err != nil {
			return nil, err
		}
		return h.Sum(nil), nil
	}
	if err := hashBody(h, r); err != nil {
		return nil, err
	}
	return h.Sum(nil), nil
}

// writeFields writes each field after its length, so no two lists of
// fields write the same bytes.
func writeFields(h hash.Hash, fields ...string) {
	for _, f := range fields {
		_ = binary.Write(h, binary.BigEndian, uint64(len(f)))
		_, _ = io.WriteString(h, f)
	}
}

func hashBody(h hash.Hash, r *http.Request) error {
	body, err := io.ReadAll(io.LimitReader(r.Body, apierr.MaxRequestBodyBytes+1))
	if err != nil {
		r.Body = replacedBody{io.MultiReader(bytes.NewReader(body), failingReader{err}), r.Body}
		return fmt.Errorf("idempotency: read body: %w", err)
	}
	if len(body) > apierr.MaxRequestBodyBytes {
		r.Body = replacedBody{io.MultiReader(bytes.NewReader(body), r.Body), r.Body}
		return errBodyTooLarge
	}
	r.Body = replacedBody{bytes.NewReader(body), r.Body}
	writeFields(h, "body")
	_, _ = h.Write(body)
	return nil
}

// hashForm parses the form into r, where the handler's own
// ParseMultipartForm finds it, so a file is read and held once.
func hashForm(h hash.Hash, w http.ResponseWriter, r *http.Request) error {
	sent := r.Body
	r.Body = http.MaxBytesReader(w, sent, maxFormBytes)
	if err := r.ParseMultipartForm(formMemoryBytes); err != nil { //nolint:gosec // bounded by the MaxBytesReader wrap above
		// A second parse would start partway through and could find a form
		// in what is left.
		r.Body = replacedBody{failingReader{err}, sent}
		return fmt.Errorf("idempotency: parse form: %w", err)
	}
	r.Body = replacedBody{failingReader{errFormParsed}, sent}

	writeFields(h, "form")
	for _, name := range slices.Sorted(maps.Keys(r.MultipartForm.Value)) {
		for _, value := range r.MultipartForm.Value[name] {
			writeFields(h, "field", name, value)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(r.MultipartForm.File)) {
		for _, file := range r.MultipartForm.File[name] {
			content, err := fileHash(file)
			if err != nil {
				// coverage:ignore reason: an already-parsed file fails to open only on a filesystem failure, not exercised by unit tests
				return err
			}
			writeFields(h, "file", name, file.Filename, string(content))
		}
	}
	return nil
}

func fileHash(header *multipart.FileHeader) ([]byte, error) {
	file, err := header.Open()
	if err != nil {
		// coverage:ignore reason: an already-parsed file fails to open only on a filesystem failure, not exercised by unit tests
		return nil, fmt.Errorf("idempotency: open file: %w", err)
	}
	defer func() { _ = file.Close() }()
	h := sha256.New()
	if _, err := io.Copy(h, file); err != nil {
		// coverage:ignore reason: an already-parsed file fails to read only on a filesystem failure, not exercised by unit tests
		return nil, fmt.Errorf("idempotency: read file: %w", err)
	}
	return h.Sum(nil), nil
}

// replacedBody reads from Reader and closes the body the server gave.
type replacedBody struct {
	io.Reader
	io.Closer
}

type failingReader struct{ err error }

func (f failingReader) Read([]byte) (int, error) { return 0, f.err }
