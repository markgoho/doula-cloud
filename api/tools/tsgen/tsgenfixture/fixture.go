// Package tsgenfixture holds the Go types tsgen's tests read.
package tsgenfixture

import (
	"time"

	"github.com/google/uuid"
)

// Mood is a named string with constants.
type Mood string

// The Moods.
const (
	MoodCalm  Mood = "calm"
	MoodAwake Mood = "awake"
)

// Plain is a named string with no constants.
type Plain string

// Stamp is embedded by Everything.
type Stamp struct {
	At time.Time `json:"at"`
}

// Everything has one of each shape tsgen reads.
type Everything struct {
	Stamp
	*Inner
	ID       uuid.UUID       `json:"id"`
	Name     string          `json:"name"`
	Maybe    *string         `json:"maybe,omitzero"`
	Skipped  *string         `json:"skipped,omitempty"`
	Zero     time.Time       `json:"zero,omitzero"`
	Rows     []Row           `json:"rows"`
	Optional []Row           `json:"optional,omitempty"`
	ByName   map[string]Mood `json:"byName"`
	Anon     struct{ A int } `json:"anon"`
	Empty    struct{}        `json:"empty"`
	Blob     []byte          `json:"blob"`
	Any      any             `json:"any,omitzero"`
	Count    int64           `json:"count,string"`
	Mood     Mood            `json:"mood"`
	Plain    Plain           `json:"plain"`
	Union    []Mood          `json:"union"`
	Hyphen   string          `json:"a-b"`
	Dash     string          `json:"-"`
	NoTag    bool
	Kept     int               `json:"kept,omitempty"`
	Flag     bool              `json:"flag,omitempty"`
	ByID     map[uuid.UUID]int `json:"byId"`
}

// WithNullPointer sends null when Maybe is nil.
type WithNullPointer struct {
	Maybe *string `json:"maybe"`
}

// WithNullValue sends null when Value is nil.
type WithNullValue struct {
	Value any `json:"value"`
}

// Reply is one value of a WithReplies: a string or a number.
type Reply any

// WithReplies holds values of a named interface type.
type WithReplies struct {
	Replies map[string]Reply `json:"replies"`
	Also    []Reply          `json:"also"`
}

// WithBareAnyMap holds values of any type at all.
type WithBareAnyMap struct {
	Values map[string]any `json:"values"`
}

// WithBareAnyList holds elements of any type at all.
type WithBareAnyList struct {
	Values []any `json:"values"`
}

// WithPointerList sends null for a nil element.
type WithPointerList struct {
	Rows []*Row `json:"rows"`
}

// WithPointerMap sends null for a nil value.
type WithPointerMap struct {
	Rows map[string]*Row `json:"rows"`
}

// WithEmitNull sends null for a nil list.
type WithEmitNull struct {
	Rows []string `json:"rows,format:emitnull"`
}

// Inner is embedded by pointer.
type Inner struct {
	Deep float64 `json:"deep"`
}

// Row is a named struct reached from a slice.
type Row struct {
	Cells []int `json:"cells"`
}

// Marshals encodes itself.
type Marshals struct{}

// MarshalJSON encodes the type its own way.
func (Marshals) MarshalJSON() ([]byte, error) { return []byte("1"), nil }

// WithMarshaler holds a type that encodes itself.
type WithMarshaler struct {
	M Marshals `json:"m"`
}

// WithChannel holds what JSON cannot carry.
type WithChannel struct {
	C chan int `json:"c"`
}

// WithKey holds a map JSON cannot key.
type WithKey struct {
	M map[float64]int `json:"m"`
}

// WithFormat holds a format tsgen does not read.
type WithFormat struct {
	T time.Time `json:"t,format:unix"`
}

// Twice names one JSON field twice.
type Twice struct {
	X string
	Y string `json:"X"`
}

// Box is generic.
type Box[T any] struct {
	Value T `json:"value"`
}

// WithBox holds a generic instance.
type WithBox struct {
	B Box[int] `json:"b"`
}

// Shape is a union's struct: Kind says which of its variants a value is, and
// Body is what that variant carries.
type Shape struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Body any    `json:"body"`
	Note string `json:"note,omitempty"`
}

// Circle is a Shape's body.
type Circle struct {
	Radius int  `json:"radius"`
	Mood   Mood `json:"mood"`
}

// Dot is a Shape's body with nothing in it.
type Dot struct{}

// Shut is what a Marked sends when it is shut: its own struct, with the tag.
type Shut struct {
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	Reason string `json:"reason"`
}

// Marked is a flat union's struct: Kind says which variant a value is, and
// At, Until and Loud are the fields only some of them carry.
type Marked struct {
	ID    string     `json:"id"`
	Kind  string     `json:"kind"`
	At    *time.Time `json:"at,omitempty"`
	Until *time.Time `json:"until,omitempty"`
	Loud  bool       `json:"loud,omitzero"`
}
