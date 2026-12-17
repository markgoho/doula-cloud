// Package profileimage turns whatever a person uploads as their picture into
// the one thing DoulaCloud stores: a small square JPEG.
//
// Everything the person sent is thrown away except its pixels. The file is
// read in full only up to a byte limit, its type is judged by its content and
// never by its name or the type the browser claimed, its pixel count is read
// from the header and limited before any pixel is decoded, and the decoded
// picture is cut to a centered square, scaled down, laid on white and
// encoded again. The new file carries no EXIF, so no location, camera or
// timestamp, and nothing hidden in the original survives.
package profileimage

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	_ "image/png" // registers the PNG decoder image.Decode finds by its format
	"io"
	"net/http"

	xdraw "golang.org/x/image/draw"
)

const (
	// MaxBytes is the most a person may upload. A phone photo is a few
	// megabytes; the app scales it down before sending, so this is the
	// limit for a client that does not.
	MaxBytes = 5 << 20
	// MaxPixels is the most pixels a picture may hold, judged from its
	// header before it is decoded. A 12-megapixel phone photo is under it;
	// it bounds what decoding can ask of the server's memory.
	MaxPixels = 16_000_000
	// MinSide is the shortest side a picture may have: smaller than this
	// cannot fill a circle at the largest size the app draws.
	MinSide = 64
	// Side is the stored picture's width and height.
	Side = 512
	// ContentType is what every stored picture is.
	ContentType = "image/jpeg"

	quality = 85
)

// What a refused picture was refused for. Each is the person's to fix, so
// the handler words each one for the form.
var (
	ErrEmpty         = errors.New("profileimage: the file is empty")
	ErrTooManyBytes  = errors.New("profileimage: the file is too large")
	ErrHEIC          = errors.New("profileimage: the file is a HEIC photo")
	ErrUnsupported   = errors.New("profileimage: the file is not a JPEG or a PNG")
	ErrUnreadable    = errors.New("profileimage: the file could not be read as a picture")
	ErrTooManyPixels = errors.New("profileimage: the picture has too many pixels")
	ErrTooSmall      = errors.New("profileimage: the picture is too small")
)

// Normalize reads a picture from r and returns the JPEG to store.
func Normalize(r io.Reader) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, MaxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("profileimage: read: %w", err)
	}
	if len(data) == 0 {
		return nil, ErrEmpty
	}
	if len(data) > MaxBytes {
		return nil, ErrTooManyBytes
	}

	switch http.DetectContentType(data) {
	case "image/jpeg", "image/png":
	default:
		if isHEIC(data) {
			return nil, ErrHEIC
		}
		return nil, ErrUnsupported
	}

	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnreadable
	}
	if int64(config.Width)*int64(config.Height) > MaxPixels {
		return nil, ErrTooManyPixels
	}
	if config.Width < MinSide || config.Height < MinSide {
		return nil, ErrTooSmall
	}

	source, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrUnreadable
	}

	square := centeredSquare(source)
	flat := image.NewRGBA(image.Rect(0, 0, square.size, square.size))
	draw.Draw(flat, flat.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
	xdraw.CatmullRom.Scale(flat, flat.Bounds(), source, square.rect, xdraw.Over, nil)

	var out bytes.Buffer
	if err := jpeg.Encode(&out, orient(flat, exifOrientation(data)), &jpeg.Options{Quality: quality}); err != nil {
		// coverage:ignore reason: encoding into a memory buffer cannot fail
		return nil, fmt.Errorf("profileimage: encode: %w", err)
	}
	return out.Bytes(), nil
}

// isHEIC reports whether data is an ISO base media file of the HEIF family,
// which is what an iPhone photo is by default and what the standard library
// cannot read. The box after the length names the file's type.
func isHEIC(data []byte) bool {
	if len(data) < 12 || string(data[4:8]) != "ftyp" {
		return false
	}
	switch string(data[8:12]) {
	case "heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1", "avif":
		return true
	}
	return false
}

// squareCut is the centered square of a picture and the size it is stored at.
type squareCut struct {
	rect image.Rectangle
	size int
}

func centeredSquare(img image.Image) squareCut {
	b := img.Bounds()
	side := min(b.Dx(), b.Dy())
	x := b.Min.X + (b.Dx()-side)/2
	y := b.Min.Y + (b.Dy()-side)/2
	return squareCut{rect: image.Rect(x, y, x+side, y+side), size: min(side, Side)}
}

// exifOrientation reads the Orientation tag from a JPEG's EXIF block, 1
// (upright) when there is none or it cannot be read. A PNG has none.
func exifOrientation(data []byte) int {
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return 1
	}
	pos := 2
	for pos+4 <= len(data) {
		if data[pos] != 0xFF {
			return 1
		}
		marker := data[pos+1]
		length := int(data[pos+2])<<8 | int(data[pos+3])
		if marker == 0xDA || length < 2 {
			return 1
		}
		end := pos + 2 + length
		if end > len(data) {
			return 1
		}
		if marker == 0xE1 {
			if o := orientationFromEXIF(data[pos+4 : end]); o != 0 {
				return o
			}
		}
		pos = end
	}
	return 1
}

func orientationFromEXIF(segment []byte) int {
	if len(segment) < 14 || string(segment[:6]) != "Exif\x00\x00" {
		return 0
	}
	tiff := segment[6:]
	var u16 func([]byte) int
	var u32 func([]byte) int
	switch string(tiff[:2]) {
	case "II":
		u16 = func(b []byte) int { return int(b[0]) | int(b[1])<<8 }
		u32 = func(b []byte) int { return int(b[0]) | int(b[1])<<8 | int(b[2])<<16 | int(b[3])<<24 }
	case "MM":
		u16 = func(b []byte) int { return int(b[0])<<8 | int(b[1]) }
		u32 = func(b []byte) int { return int(b[0])<<24 | int(b[1])<<16 | int(b[2])<<8 | int(b[3]) }
	default:
		return 0
	}
	offset := u32(tiff[4:8])
	if offset < 8 || offset+2 > len(tiff) {
		return 0
	}
	count := u16(tiff[offset:])
	for i := range count {
		entry := offset + 2 + i*12
		if entry+12 > len(tiff) {
			return 0
		}
		if u16(tiff[entry:]) == 0x0112 {
			if o := u16(tiff[entry+8:]); o >= 1 && o <= 8 {
				return o
			}
			return 0
		}
	}
	return 0
}

// orient turns a square picture the way its EXIF orientation says the camera
// was held, so the stored picture is upright without the tag.
func orient(img *image.RGBA, orientation int) image.Image {
	if orientation <= 1 {
		return img
	}
	n := img.Bounds().Dx()
	out := image.NewRGBA(img.Bounds())
	for y := range n {
		for x := range n {
			sx, sy := x, y
			switch orientation {
			case 2:
				sx = n - 1 - x
			case 3:
				sx, sy = n-1-x, n-1-y
			case 4:
				sy = n - 1 - y
			case 5:
				sx, sy = y, x
			case 6:
				sx, sy = y, n-1-x
			case 7:
				sx, sy = n-1-y, n-1-x
			case 8:
				sx, sy = n-1-y, x
			}
			out.Set(x, y, img.At(sx, sy))
		}
	}
	return out
}
