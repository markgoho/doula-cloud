package profileimage

import "testing"

func TestExifOrientation_AnythingItCannotReadIsUpright(t *testing.T) {
	xmp := append([]byte{0xFF, 0xE1, 0, 8}, []byte("http:/")...)
	exifAfterXMP := append(append([]byte{0xFF, 0xD8}, xmp...),
		0xFF, 0xE1, 0, 30,
		'E', 'x', 'i', 'f', 0, 0, 'I', 'I', 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 3, 0, 0, 0)

	tests := map[string][]byte{
		"not a JPEG":               {0x89, 'P', 'N', 'G'},
		"too short":                {0xFF, 0xD8},
		"a segment with no marker": {0xFF, 0xD8, 0x00, 0x00, 0x00, 0x04},
		"the scan before any EXIF": {0xFF, 0xD8, 0xFF, 0xDA, 0, 4, 0, 0},
		"a segment shorter than its own length field": {0xFF, 0xD8, 0xFF, 0xE0, 0, 1, 0, 0},
		"a segment that runs past the end":            {0xFF, 0xD8, 0xFF, 0xE0, 0, 50, 0, 0},
		"only segments that are not EXIF":             {0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0},
		"an EXIF block too short to hold a header":    {0xFF, 0xD8, 0xFF, 0xE1, 0, 6, 'E', 'x', 'i', 'f'},
	}
	for name, data := range tests {
		if got := exifOrientation(data); got != 1 {
			t.Errorf("%s: orientation = %d, want 1", name, got)
		}
	}
	if got := exifOrientation(exifAfterXMP); got != 3 {
		t.Errorf("EXIF after another APP1 segment: orientation = %d, want 3", got)
	}
}

func TestIsHEIC(t *testing.T) {
	if isHEIC([]byte("short")) {
		t.Error("a file shorter than a type box is not HEIC")
	}
	if isHEIC([]byte{0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'}) {
		t.Error("an MP4 is not HEIC")
	}
	if !isHEIC([]byte{0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c'}) {
		t.Error("a heic brand is HEIC")
	}
}
