package profileimage_test

import (
	"bytes"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/draw"
	"image/gif"
	"image/jpeg"
	"image/png"
	"testing"

	"doula-cloud/api/internal/profileimage"
)

func solid(w, h int, c color.Color) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.Draw(img, img.Bounds(), image.NewUniform(c), image.Point{}, draw.Src)
	return img
}

func pngBytes(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func jpegBytes(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// withOrientation puts an EXIF block holding one Orientation tag, and a GPS
// marker the stored file must not keep, straight after the JPEG's SOI.
func withOrientation(data []byte, orientation uint16) []byte {
	tiff := []byte{'I', 'I', 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}
	binary.LittleEndian.PutUint16(tiff[18:], orientation)
	body := append([]byte("Exif\x00\x00"), tiff...)
	body = append(body, []byte("GPSLatitude=43.15")...)
	segment := []byte{0xFF, 0xE1, byte((len(body) + 2) >> 8), byte(len(body) + 2)} //nolint:gosec // a test segment a few bytes long, far inside a byte
	segment = append(segment, body...)
	out := append([]byte{}, data[:2]...)
	out = append(out, segment...)
	return append(out, data[2:]...)
}

func decode(t *testing.T, data []byte) image.Image {
	t.Helper()
	img, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("the stored picture is not a JPEG: %v", err)
	}
	return img
}

func isRedish(c color.Color) bool {
	r, g, b, _ := c.RGBA()
	return r>>8 > 180 && g>>8 < 90 && b>>8 < 90
}

func TestNormalize_CutsALandscapePNGToACenteredSquareJPEG(t *testing.T) {
	src := solid(1200, 600, color.RGBA{0, 0, 255, 255})
	draw.Draw(src, image.Rect(0, 0, 300, 600), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)
	draw.Draw(src, image.Rect(900, 0, 1200, 600), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)

	out, err := profileimage.Normalize(bytes.NewReader(pngBytes(t, src)))
	if err != nil {
		t.Fatal(err)
	}
	img := decode(t, out)
	if got := img.Bounds().Size(); got != (image.Point{profileimage.Side, profileimage.Side}) {
		t.Fatalf("size = %v, want %dx%d", got, profileimage.Side, profileimage.Side)
	}
	if isRedish(img.At(5, 256)) || isRedish(img.At(506, 256)) {
		t.Fatal("the red edges of the landscape are in the square, which is cut from the center")
	}
}

func TestNormalize_KeepsASmallPictureAtItsOwnSize(t *testing.T) {
	out, err := profileimage.Normalize(bytes.NewReader(pngBytes(t, solid(200, 100, color.White))))
	if err != nil {
		t.Fatal(err)
	}
	if got := decode(t, out).Bounds().Size(); got != (image.Point{100, 100}) {
		t.Fatalf("size = %v, want 100x100, never scaled up", got)
	}
}

func TestNormalize_LaysATransparentPNGOnWhite(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 100, 100))
	out, err := profileimage.Normalize(bytes.NewReader(pngBytes(t, src)))
	if err != nil {
		t.Fatal(err)
	}
	r, g, b, _ := decode(t, out).At(50, 50).RGBA()
	if r>>8 < 250 || g>>8 < 250 || b>>8 < 250 {
		t.Fatalf("pixel = %d,%d,%d, want white", r>>8, g>>8, b>>8)
	}
}

func TestNormalize_StripsEXIFAndTurnsThePictureUpright(t *testing.T) {
	src := solid(200, 200, color.RGBA{0, 0, 255, 255})
	draw.Draw(src, image.Rect(0, 0, 100, 100), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)
	tagged := withOrientation(jpegBytes(t, src), 6)
	if !bytes.Contains(tagged, []byte("GPSLatitude")) {
		t.Fatal("the fixture lost its location data")
	}

	out, err := profileimage.Normalize(bytes.NewReader(tagged))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(out, []byte("GPSLatitude")) || bytes.Contains(out, []byte("Exif")) {
		t.Fatal("the stored picture still carries the original's metadata")
	}
	img := decode(t, out)
	if !isRedish(img.At(150, 50)) {
		t.Fatalf("orientation 6 puts the top-left corner at the top-right, got %v", img.At(150, 50))
	}
	if isRedish(img.At(50, 50)) {
		t.Fatal("the corner is still at the top-left")
	}
}

func TestNormalize_EveryOrientationKeepsTheCornerWhereTheTagSays(t *testing.T) {
	want := map[uint16][2]int{
		1: {50, 50}, 2: {150, 50}, 3: {150, 150}, 4: {50, 150},
		5: {50, 50}, 6: {150, 50}, 7: {150, 150}, 8: {50, 150},
	}
	for orientation, corner := range want {
		src := solid(200, 200, color.RGBA{0, 0, 255, 255})
		draw.Draw(src, image.Rect(0, 0, 100, 100), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)
		out, err := profileimage.Normalize(bytes.NewReader(withOrientation(jpegBytes(t, src), orientation)))
		if err != nil {
			t.Fatal(err)
		}
		if got := decode(t, out).At(corner[0], corner[1]); !isRedish(got) {
			t.Fatalf("orientation %d: pixel %v = %v, want the red corner", orientation, corner, got)
		}
	}
}

func TestNormalize_ReadsABigEndianOrientationAndIgnoresAnUnreadableOne(t *testing.T) {
	src := jpegBytes(t, solid(100, 100, color.White))
	garbage := func(tiff []byte) []byte {
		body := append([]byte("Exif\x00\x00"), tiff...)
		segment := []byte{0xFF, 0xE1, byte((len(body) + 2) >> 8), byte(len(body) + 2)} //nolint:gosec // a test segment a few bytes long, far inside a byte
		segment = append(segment, body...)
		return append(append(append([]byte{}, src[:2]...), segment...), src[2:]...)
	}
	for name, tiff := range map[string][]byte{
		"big endian":         {'M', 'M', 0, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 3, 0, 0, 0, 0, 0, 0},
		"unknown byte order": {'X', 'X', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
		"offset past end":    {'I', 'I', 0x2A, 0, 0xFF, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0},
		"truncated entry":    {'I', 'I', 0x2A, 0, 8, 0, 0, 0, 9, 0, 0x12, 1},
		"other tag":          {'I', 'I', 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x0F, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0},
		"impossible value":   {'I', 'I', 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0},
	} {
		if _, err := profileimage.Normalize(bytes.NewReader(garbage(tiff))); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
	}
	if _, err := profileimage.Normalize(bytes.NewReader(append(append([]byte{}, src[:2]...), 0xFF, 0xE1, 0, 2, 'x'))); err == nil {
		t.Fatal("a JPEG cut short is not a picture")
	}
}

func TestNormalize_Refusals(t *testing.T) {
	heic := append([]byte{0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c'}, make([]byte, 40)...)
	var gifBytes bytes.Buffer
	if err := gif.Encode(&gifBytes, solid(100, 100, color.White), nil); err != nil {
		t.Fatal(err)
	}
	huge := pngBytes(t, solid(100, 100, color.White))
	patchPNGSize(huge, 5000, 4000)
	small := pngBytes(t, solid(40, 40, color.White))

	tests := []struct {
		name string
		data []byte
		want error
	}{
		{"empty", nil, profileimage.ErrEmpty},
		{"too many bytes", make([]byte, profileimage.MaxBytes+1), profileimage.ErrTooManyBytes},
		{"a HEIC photo", heic, profileimage.ErrHEIC},
		{"a GIF", gifBytes.Bytes(), profileimage.ErrUnsupported},
		{"text", []byte("<svg onload=alert(1)>"), profileimage.ErrUnsupported},
		{"a file too short to name its type", []byte("abc"), profileimage.ErrUnsupported},
		{"a PNG header with no picture behind it", pngBytes(t, solid(100, 100, color.White))[:30], profileimage.ErrUnreadable},
		{"too many pixels", huge, profileimage.ErrTooManyPixels},
		{"too small", small, profileimage.ErrTooSmall},
	}
	for _, tt := range tests {
		if _, err := profileimage.Normalize(bytes.NewReader(tt.data)); !errors.Is(err, tt.want) {
			t.Errorf("%s: err = %v, want %v", tt.name, err, tt.want)
		}
	}
}

func TestNormalize_AFileThatLooksLikeAPictureButDecodesToNothingIsUnreadable(t *testing.T) {
	data := pngBytes(t, solid(100, 100, color.White))
	data = data[:len(data)-40]
	if _, err := profileimage.Normalize(bytes.NewReader(data)); !errors.Is(err, profileimage.ErrUnreadable) {
		t.Fatalf("err = %v, want ErrUnreadable", err)
	}
}

func TestNormalize_ReportsAReaderThatFails(t *testing.T) {
	if _, err := profileimage.Normalize(failingReader{}); err == nil {
		t.Fatal("want an error")
	}
}

type failingReader struct{}

func (failingReader) Read([]byte) (int, error) { return 0, errors.New("boom") }

// patchPNGSize rewrites a PNG's IHDR width and height, and the CRC after
// them, so the header claims a size no pixels back.
func patchPNGSize(data []byte, w, h uint32) {
	binary.BigEndian.PutUint32(data[16:], w)
	binary.BigEndian.PutUint32(data[20:], h)
	binary.BigEndian.PutUint32(data[29:], crc32.ChecksumIEEE(data[12:29]))
}
