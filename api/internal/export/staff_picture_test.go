package export_test

import (
	"bytes"
	"testing"

	"doula-cloud/api/internal/staffauth"
)

const exportedPictureVersion = "5b0d7e0a-2f55-4c1f-8f3e-6a1b9c0d4e22"

func TestHandler_ExportCarriesEachMembersPictureAsAFile(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE staff SET picture_version = $1 WHERE id = $2`, exportedPictureVersion, e.Staff.ID)
	if err := e.store.Put(t.Context(), staffauth.PictureObjectPath(e.Staff.ID, exportedPictureVersion), "image/jpeg", bytes.NewReader([]byte("jpeg bytes"))); err != nil {
		t.Fatal(err)
	}

	files := e.archive()

	file := "staff-pictures/" + e.Staff.ID + ".jpg"
	if files[file] != "jpeg bytes" {
		t.Fatalf("%s = %q, want the stored picture", file, files[file])
	}
	if got := onlyRow(t, "staff.csv", e.csvFile("staff.csv")).get("picture_file"); got != file {
		t.Fatalf("staff.csv picture_file = %q, want %q", got, file)
	}
}

func TestHandler_ExportNamesNoFileForAMemberWithNoPicture(t *testing.T) {
	e := newEnv(t)

	if got := onlyRow(t, "staff.csv", e.csvFile("staff.csv")).get("picture_file"); got != "" {
		t.Fatalf("staff.csv picture_file = %q, want empty", got)
	}
	for name := range e.archive() {
		if len(name) > 15 && name[:15] == "staff-pictures/" {
			t.Fatalf("archive holds %s for a Member with no picture", name)
		}
	}
}

func TestHandler_ExportSkipsAPictureWhoseFileIsGone(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE staff SET picture_version = $1 WHERE id = $2`, exportedPictureVersion, e.Staff.ID)

	if _, ok := e.archive()["staff.csv"]; !ok {
		t.Fatal("an export with a missing picture file lost its CSVs")
	}
}
