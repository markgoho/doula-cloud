package staffauth_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/crc32"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const pictureRoute = "/api/staff/picture"

func photograph(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(img, img.Bounds(), image.NewUniform(color.RGBA{200, 80, 120, 255}), image.Point{}, draw.Src)
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func pictureForm(t *testing.T, field, filename string, content []byte) reqtest.Option {
	t.Helper()
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	if filename != "" {
		part, err := form.CreateFormFile(field, filename)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	return reqtest.Body(form.FormDataContentType(), buf.Bytes())
}

func (e *env) putPicture(content []byte) staffauth.PictureResponse {
	e.T.Helper()
	return reqtest.Expect[staffauth.PictureResponse](e.T, http.MethodPut, e.URL(pictureRoute), http.StatusOK,
		e.SignedIn, pictureForm(e.T, "picture", "me.png", content))
}

func (e *env) storedPictureVersion(staffID string) sql.NullString {
	e.T.Helper()
	var version sql.NullString
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT picture_version::text FROM staff WHERE id = $1`, staffID).Scan(&version); err != nil {
		e.T.Fatalf("read picture version: %v", err)
	}
	return version
}

func (e *env) hasObject(path string) bool {
	e.T.Helper()
	got, err := e.store.Get(e.T.Context(), path)
	if errors.Is(err, objectstore.ErrNotFound) {
		return false
	}
	if err != nil {
		e.T.Fatal(err)
	}
	_ = got.Close()
	return true
}

func (e *env) pictureEntries(action activity.MembershipAction) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = $1 AND subject_id = $2`, string(action), e.Staff.ID)
}

func TestPutPicture_StoresASquareJPEGAndTheSessionReadsItsVersion(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	got := e.putPicture(photograph(t, 1200, 800))

	if v := e.storedPictureVersion(e.Staff.ID); v.String != got.PictureVersion {
		t.Fatalf("stored version = %v, response %q", v, got.PictureVersion)
	}
	path := staffauth.PictureObjectPath(e.Staff.ID, got.PictureVersion)
	stored, err := e.store.Get(t.Context(), path)
	if err != nil {
		t.Fatalf("the picture is not stored at %s: %v", path, err)
	}
	defer func() { _ = stored.Close() }()
	img, err := jpeg.Decode(stored)
	if err != nil || img.Bounds().Dx() != 512 || img.Bounds().Dy() != 512 {
		t.Fatalf("stored picture = %v, %v, want a 512 square JPEG", img, err)
	}
	if session := e.sessionAs(e.SignedIn); session.PictureVersion != got.PictureVersion {
		t.Fatalf("session pictureVersion = %q, want %q", session.PictureVersion, got.PictureVersion)
	}
	if e.pictureEntries(activity.ActionPictureAdded) != 1 {
		t.Fatal("adding a picture is not in the Activity record")
	}
}

func TestPutPicture_ReplacingKeepsOneObjectAndRecordsAChange(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	first := e.putPicture(photograph(t, 300, 300))
	second := e.putPicture(photograph(t, 400, 400))

	if first.PictureVersion == second.PictureVersion {
		t.Fatal("a replacement kept the old version, so a device would keep the old picture")
	}
	if e.hasObject(staffauth.PictureObjectPath(e.Staff.ID, first.PictureVersion)) {
		t.Fatal("the replaced picture's file is still stored")
	}
	if !e.hasObject(staffauth.PictureObjectPath(e.Staff.ID, second.PictureVersion)) {
		t.Fatal("the new picture is not stored")
	}
	if e.pictureEntries(activity.ActionPictureAdded) != 1 || e.pictureEntries(activity.ActionPictureChanged) != 1 {
		t.Fatal("want one added and one changed entry")
	}
}

func TestPutPicture_IsRecordedAtEveryPracticeThePersonBelongsTo(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Second Practice"))
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
	        VALUES ($1, $2, ARRAY['doula']::practice_role[], 'contractor')`, other.ID, e.Staff.ID)

	e.putPicture(photograph(t, 200, 200))

	if got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(DISTINCT practice_id) FROM activity WHERE action = $1 AND subject_id = $2`,
		string(activity.ActionPictureAdded), e.Staff.ID); got != 2 {
		t.Fatalf("recorded at %d Practices, want 2", got)
	}
}

func TestPutPicture_Refusals(t *testing.T) {
	heic := append([]byte{0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c'}, make([]byte, 64)...)
	cases := []struct {
		name    string
		status  int
		message string
		option  func(t *testing.T) reqtest.Option
	}{
		{"a HEIC photo", http.StatusUnprocessableEntity, staffauth.MsgPictureHEIC,
			func(t *testing.T) reqtest.Option { return pictureForm(t, "picture", "IMG_1.heic", heic) }},
		{"a document", http.StatusUnprocessableEntity, staffauth.MsgPictureWrongType,
			func(t *testing.T) reqtest.Option {
				return pictureForm(t, "picture", "me.jpg", []byte("%PDF-1.7 not a picture"))
			}},
		{"an empty file", http.StatusUnprocessableEntity, staffauth.MsgPictureEmpty,
			func(t *testing.T) reqtest.Option { return pictureForm(t, "picture", "me.png", []byte{}) }},
		{"a picture cut short", http.StatusUnprocessableEntity, staffauth.MsgPictureUnread,
			func(t *testing.T) reqtest.Option {
				return pictureForm(t, "picture", "me.png", photograph(t, 100, 100)[:30])
			}},
		{"a picture too small", http.StatusUnprocessableEntity, staffauth.MsgPictureTooSmall,
			func(t *testing.T) reqtest.Option { return pictureForm(t, "picture", "me.png", photograph(t, 20, 20)) }},
		{"nothing selected", http.StatusBadRequest, staffauth.MsgPictureNeeded,
			func(t *testing.T) reqtest.Option { return pictureForm(t, "picture", "", nil) }},
		{"the wrong field", http.StatusBadRequest, staffauth.MsgPictureNeeded,
			func(t *testing.T) reqtest.Option { return pictureForm(t, "avatar", "me.png", photograph(t, 100, 100)) }},
		{"not a form at all", http.StatusBadRequest, staffauth.MsgPictureNeeded,
			func(*testing.T) reqtest.Option { return reqtest.Body("text/plain", []byte("hello")) }},
		// jscpd:ignore-start -- table rows of refusals, each a case of its own, in the shape the credentials table has
		{"a file just over the limit", http.StatusRequestEntityTooLarge, staffauth.MsgPictureTooLarge,
			func(t *testing.T) reqtest.Option {
				return pictureForm(t, "picture", "me.png", append(photograph(t, 100, 100), make([]byte, 5<<20)...))
			}},
		{"more bytes than allowed", http.StatusRequestEntityTooLarge, staffauth.MsgPictureTooLarge,
			func(t *testing.T) reqtest.Option {
				return pictureForm(t, "picture", "me.png", append(photograph(t, 100, 100), make([]byte, 6<<20)...))
			}},
		// jscpd:ignore-end
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Doula()))
			out := apierrtest.Expect(t, http.MethodPut, e.URL(pictureRoute), c.status, e.SignedIn, c.option(t))
			if out.Details["picture"] != c.message {
				t.Fatalf("details = %v, want picture: %q", out.Details, c.message)
			}
			if e.storedPictureVersion(e.Staff.ID).Valid || e.pictureEntries(activity.ActionPictureAdded) != 0 {
				t.Fatal("a refused picture changed something")
			}
		})
	}
}

func TestPutPicture_TooManyPixelsIsRefusedBeforeDecoding(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	huge := photograph(t, 100, 100)
	binary.BigEndian.PutUint32(huge[16:], 5000)
	binary.BigEndian.PutUint32(huge[20:], 4000)
	binary.BigEndian.PutUint32(huge[29:], crc32.ChecksumIEEE(huge[12:29]))

	out := apierrtest.Expect(t, http.MethodPut, e.URL(pictureRoute), http.StatusUnprocessableEntity, e.SignedIn,
		pictureForm(t, "picture", "me.png", huge))
	if out.Details["picture"] != staffauth.MsgPictureTooBig {
		t.Fatalf("details = %v", out.Details)
	}
}

func TestPutPicture_AStoreThatCannotWriteLeavesTheRowAlone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()), withStore(brokenStore{ObjectStore: objectstore.NewMemoryStore(), failPut: true}))

	reqtest.ExpectStatus(t, http.MethodPut, e.URL(pictureRoute), http.StatusInternalServerError, e.SignedIn,
		pictureForm(t, "picture", "me.png", photograph(t, 100, 100)))
	if e.storedPictureVersion(e.Staff.ID).Valid {
		t.Fatal("the row names a picture that was never stored")
	}
}

func TestPutPicture_RefusesAStranger(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	reqtest.ExpectStatus(t, http.MethodPut, e.URL(pictureRoute), http.StatusUnauthorized,
		reqtest.Session(""), pictureForm(t, "picture", "me.png", photograph(t, 100, 100)))
}

func TestDeletePicture_RemovesTheFileTheVersionAndRecordsIt(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	put := e.putPicture(photograph(t, 200, 200))

	reqtest.ExpectStatus(t, http.MethodDelete, e.URL(pictureRoute), http.StatusNoContent, e.SignedIn)

	if e.storedPictureVersion(e.Staff.ID).Valid {
		t.Fatal("the row still names a picture")
	}
	if e.hasObject(staffauth.PictureObjectPath(e.Staff.ID, put.PictureVersion)) {
		t.Fatal("the picture's file is still stored")
	}
	if e.pictureEntries(activity.ActionPictureRemoved) != 1 {
		t.Fatal("removing a picture is not in the Activity record")
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.URL(pictureRoute), http.StatusNoContent, e.SignedIn)
	if e.pictureEntries(activity.ActionPictureRemoved) != 1 {
		t.Fatal("removing nothing was recorded as a removal")
	}
}

func TestDeletePicture_AStoreThatCannotDeleteKeepsThePicture(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()), withStore(brokenStore{ObjectStore: objectstore.NewMemoryStore(), failDelete: true}))
	e.putPicture(photograph(t, 200, 200))

	reqtest.ExpectStatus(t, http.MethodDelete, e.URL(pictureRoute), http.StatusInternalServerError, e.SignedIn)

	if !e.storedPictureVersion(e.Staff.ID).Valid {
		t.Fatal("the row lost its picture though the file could not be deleted")
	}
	if e.pictureEntries(activity.ActionPictureRemoved) != 0 {
		t.Fatal("a removal that did not happen is in the Activity record")
	}
}

func TestOwnPicture_ServesTheBytesAndCachesAnAddressThatNamesItsVersion(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	put := e.putPicture(photograph(t, 200, 200))

	versioned := reqtest.Get(t, e.URL(pictureRoute+"?v="+put.PictureVersion), e.SignedIn)
	defer func() { _ = versioned.Body.Close() }()
	reqtest.RequireStatus(t, versioned, http.StatusOK)
	if got := versioned.Header.Get("Content-Type"); got != "image/jpeg" {
		t.Fatalf("Content-Type = %q", got)
	}
	if got := versioned.Header.Get("Cache-Control"); got != "private, max-age=31536000, immutable" {
		t.Fatalf("Cache-Control = %q, want it kept for good on its own version", got)
	}
	if versioned.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("a picture is served without nosniff")
	}
	body, _ := io.ReadAll(versioned.Body)
	if _, err := jpeg.Decode(bytes.NewReader(body)); err != nil {
		t.Fatalf("body is not a JPEG: %v", err)
	}

	bare := reqtest.Get(t, e.URL(pictureRoute), e.SignedIn)
	defer func() { _ = bare.Body.Close() }()
	if got := bare.Header.Get("Cache-Control"); got != "private, no-cache" {
		t.Fatalf("an address with no version said %q, want it asked again every time", got)
	}
	stale := reqtest.Get(t, e.URL(pictureRoute+"?v=old"), e.SignedIn)
	defer func() { _ = stale.Body.Close() }()
	if got := stale.Header.Get("Cache-Control"); got != "private, no-cache" {
		t.Fatalf("an old version said %q, want it asked again every time", got)
	}
}

func TestOwnPicture_NoPictureIs404AndAMissingFileIs404(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(pictureRoute), http.StatusNotFound, e.SignedIn)

	put := e.putPicture(photograph(t, 200, 200))
	if err := e.store.Delete(t.Context(), staffauth.PictureObjectPath(e.Staff.ID, put.PictureVersion)); err != nil {
		t.Fatal(err)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(pictureRoute), http.StatusNotFound, e.SignedIn)
}

func TestOwnPicture_AStoreThatCannotReadIs500(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()), withStore(brokenStore{ObjectStore: objectstore.NewMemoryStore(), failGet: true}))
	e.Exec(`UPDATE staff SET picture_version = gen_random_uuid() WHERE id = $1`, e.Staff.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(pictureRoute), http.StatusInternalServerError, e.SignedIn)
}

func TestPracticePicture_AFellowMemberReadsItAndTheSessionListsIt(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	colleague := e.Colleague(fixture.Doula())
	other := e.Colleague(fixture.Doula())
	put := reqtest.Expect[staffauth.PictureResponse](t, http.MethodPut, e.URL(pictureRoute), http.StatusOK,
		e.As(colleague), pictureForm(t, "picture", "me.png", photograph(t, 200, 200)))

	url := e.PracticeURL("/staff/" + colleague.ID + "/picture?v=" + put.PictureVersion)
	// jscpd:ignore-start -- the cache assertion the portal's test makes of the same header
	resp := reqtest.Get(t, url, e.SignedIn)
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	if got := resp.Header.Get("Cache-Control"); got != "private, max-age=31536000, immutable" {
		t.Fatalf("Cache-Control = %q", got)
	}
	// jscpd:ignore-end

	session := reqtest.Expect[staffauth.PracticeSessionResponse](t, http.MethodGet, e.PracticeURL("/session"), http.StatusOK, e.SignedIn)
	if len(session.Pictures) != 1 || session.Pictures[0].StaffID != colleague.ID || session.Pictures[0].Version != put.PictureVersion {
		t.Fatalf("session pictures = %+v, want only %s's", session.Pictures, colleague.ID)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/staff/"+other.ID+"/picture"), http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/staff/not-a-uuid/picture"), http.StatusBadRequest, e.SignedIn)
}

func TestPracticePicture_ReachesNoOneOutsideThePractice(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	colleague := e.Colleague(fixture.Doula())
	reqtest.Expect[staffauth.PictureResponse](t, http.MethodPut, e.URL(pictureRoute), http.StatusOK,
		e.As(colleague), pictureForm(t, "picture", "me.png", photograph(t, 200, 200)))

	otherPractice := fixture.Practice(t, e.DB, fixture.PracticeName("Elsewhere"))
	stranger := fixture.Staff(t, e.DB, otherPractice, fixture.Doula())
	path := "/api/practices/" + e.Practice.ID + "/staff/" + colleague.ID + "/picture"
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(path), http.StatusForbidden, e.As(stranger))
	viaTheirOwnPractice := "/api/practices/" + otherPractice.ID + "/staff/" + colleague.ID + "/picture"
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(viaTheirOwnPractice), http.StatusNotFound, e.As(stranger))

	e.Exec(`DELETE FROM practice_memberships WHERE staff_id = $1`, colleague.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.URL(path), http.StatusNotFound, e.SignedIn)
}

func TestDeleteLogin_DeletesThePictureFileAndClearsTheVersion(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	put := e.putPicture(photograph(t, 200, 200))
	path := staffauth.PictureObjectPath(e.Staff.ID, put.PictureVersion)
	if !e.hasObject(path) {
		t.Fatal("setup: no picture stored")
	}

	e.erase()

	if e.hasObject(path) {
		t.Fatal("the picture's file survived the erasure of the login")
	}
	if e.storedPictureVersion(e.Staff.ID).Valid {
		t.Fatal("the redacted row still names a picture")
	}
}

func TestDeleteLogin_WithoutAPictureNeverTouchesTheStore(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()), withStore(brokenStore{ObjectStore: objectstore.NewMemoryStore(), failDelete: true}))
	e.erase()
}

func TestDeleteLogin_AStoreThatCannotDeleteRollsTheErasureBack(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()), withStore(brokenStore{ObjectStore: objectstore.NewMemoryStore(), failDelete: true}))
	e.Exec(`UPDATE staff SET picture_version = gen_random_uuid() WHERE id = $1`, e.Staff.ID)

	e.deleteLogin(http.StatusInternalServerError, e.SignedIn, true)

	if !e.storedPictureVersion(e.Staff.ID).Valid {
		t.Fatal("the erasure changed the row though the file could not be deleted")
	}
	if name, _, _, deleted := readStaffRow(t, e.DB, e.Staff.ID); deleted || name == staffauth.DeletedStaffName {
		t.Fatal("the login was redacted though the picture's file was not deleted")
	}
}

// brokenStore fails the one operation it is asked to.
type brokenStore struct {
	objectstore.ObjectStore
	failPut, failGet, failDelete bool
}

func (s brokenStore) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	if s.failPut {
		return errors.New("simulated store failure")
	}
	if err := s.ObjectStore.Put(ctx, path, contentType, r); err != nil {
		return fmt.Errorf("put: %w", err)
	}
	return nil
}

func (s brokenStore) Get(ctx context.Context, path string) (io.ReadCloser, error) {
	if s.failGet {
		return nil, errors.New("simulated store failure")
	}
	got, err := s.ObjectStore.Get(ctx, path)
	if err != nil {
		return nil, fmt.Errorf("get: %w", err)
	}
	return got, nil
}

func (s brokenStore) Delete(ctx context.Context, path string) error {
	if s.failDelete {
		return errors.New("simulated store failure")
	}
	if err := s.ObjectStore.Delete(ctx, path); err != nil {
		return fmt.Errorf("delete: %w", err)
	}
	return nil
}
