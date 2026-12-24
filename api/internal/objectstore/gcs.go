package objectstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"

	"cloud.google.com/go/storage"
	"google.golang.org/api/googleapi"
	"google.golang.org/api/iterator"
)

// GCSStore is the production ObjectStore, backed by one GCS bucket -- the
// same bucket ADR-0002 and #56's Implementation Decisions intend for a
// future Contract-PDF feature to reuse.
type GCSStore struct {
	client *storage.Client
	bucket string
}

// NewGCSStore wraps an existing *storage.Client -- callers construct the
// client once at startup (it manages its own connection pool) and share it
// across any future ObjectStore-backed feature.
func NewGCSStore(client *storage.Client, bucket string) *GCSStore {
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	return &GCSStore{client: client, bucket: bucket}
}

// Put uploads r's contents to path, overwriting any existing object there.
func (s *GCSStore) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	w := s.client.Bucket(s.bucket).Object(path).NewWriter(ctx)
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	w.ContentType = contentType
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	if _, err := io.Copy(w, r); err != nil {
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		_ = w.Close()
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		return fmt.Errorf("objectstore: put %s: %w", path, err)
	}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	if err := w.Close(); err != nil {
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		return fmt.Errorf("objectstore: put %s: close: %w", path, err)
	}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	return nil
}

// Get opens a reader for path's contents. Callers must Close it. Returns
// an error matching ErrNotFound (via errors.Is) when path doesn't exist,
// the same sentinel MemoryStore.Get returns, so a caller can branch on
// "not found" without caring which ObjectStore implementation is wired
// in.
func (s *GCSStore) Get(ctx context.Context, path string) (io.ReadCloser, error) {
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	r, err := s.client.Bucket(s.bucket).Object(path).NewReader(ctx)
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	if err != nil {
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		return nil, wrapGetError(path, err)
	}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	return r, nil
}

// Delete removes path's object. An object that is already gone is a
// success.
func (s *GCSStore) Delete(ctx context.Context, path string) error {
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	return wrapDeleteError(path, s.client.Bucket(s.bucket).Object(path).Delete(ctx))
}

// List returns the first limit paths under prefix, from from on. GCS lists in
// the order of the paths' UTF-8 bytes.
func (s *GCSStore) List(ctx context.Context, prefix, from string, limit int) ([]string, error) {
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	query := &storage.Query{Prefix: prefix, StartOffset: from}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	if err := query.SetAttrSelection([]string{"Name"}); err != nil {
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		return nil, fmt.Errorf("objectstore: list %s: %w", prefix, err)
	}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	var paths []string
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	objects := s.client.Bucket(s.bucket).Objects(ctx, query)
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	objects.PageInfo().MaxSize = limit
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	for len(paths) < limit {
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		attrs, err := objects.Next()
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		if errors.Is(err, iterator.Done) {
			// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
			return paths, nil
		}
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		if err != nil {
			// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
			return nil, fmt.Errorf("objectstore: list %s: %w", prefix, err)
		}
		// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
		paths = append(paths, attrs.Name)
	}
	// coverage:ignore reason: requires a real GCS bucket and network access, not exercised by unit tests
	return paths, nil
}

// refusals are the reasons of a 403 that can be about one object: a hold,
// retention, and an access policy that denies it. The other reasons are about
// the account or the request
// (https://docs.cloud.google.com/storage/docs/json_api/v1/status-codes).
var refusals = map[string]error{
	"objectUnderActiveHold":   ErrRefused,
	"retentionPolicyNotMet":   ErrRefused,
	"forbidden":               ErrDenied,
	"insufficientPermissions": ErrDenied,
}

// wrapDeleteError treats the GCS client's not-found sentinel as success, maps
// a refusal onto ErrRefused and wraps any other failure. Pulled out of Delete
// so it is testable without a real GCS bucket.
func wrapDeleteError(path string, err error) error {
	if err == nil || errors.Is(err, storage.ErrObjectNotExist) {
		return nil
	}
	if answer, ok := errors.AsType[*googleapi.Error](err); ok && answer.Code == http.StatusForbidden && len(answer.Errors) > 0 {
		if refusal := refusals[answer.Errors[0].Reason]; refusal != nil {
			return fmt.Errorf("%w: %s: %w", refusal, path, err)
		}
	}
	return fmt.Errorf("objectstore: delete %s: %w", path, err)
}

// wrapGetError maps the GCS client's own not-found sentinel
// (storage.ErrObjectNotExist) onto ErrNotFound. Pulled out of Get so its
// mapping logic is testable without a real GCS bucket -- fed a canned
// error instead of one from the network.
//
// #305: app/e2e/message-attachment.e2e.ts's "attachment object is
// missing from the store" spec drives this against the local e2e stack's
// fake-gcs-server (see docs/testing/e2e.md) and confirms it does return
// storage.ErrObjectNotExist for a missing object -- but that is the
// emulator, not real GCS. Whether real GCS agrees stays unverified: no
// test anywhere in this repo reaches a real bucket. If the two ever
// disagree, a missing object would 404 against the emulator and 500
// against production.
func wrapGetError(path string, err error) error {
	if errors.Is(err, storage.ErrObjectNotExist) {
		return fmt.Errorf("objectstore: get %s: %w", path, ErrNotFound)
	}
	return fmt.Errorf("objectstore: get %s: %w", path, err)
}
