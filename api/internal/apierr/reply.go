package apierr

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
)

// Endpoint is a handler together with the type its success body encodes
// (ADR-0081, #3808). A route mounted with one carries that type into the
// route table, which is where the app's generated types are taken from, so
// the type the app reads and the type the handler writes are one fact.
type Endpoint[T any] struct {
	http.Handler
	also []reflect.Type
}

// Responder is what a router asks a mounted handler: the types its success
// bodies encode, the first being the route's own.
type Responder interface {
	Responses() []reflect.Type
}

// Responses is the route's type followed by any other body the route is
// declared to send.
func (e Endpoint[T]) Responses() []reflect.Type {
	return append([]reflect.Type{reflect.TypeFor[T]()}, e.also...)
}

// NoBody is the type of a route that answers with no body. Reply[NoBody].JSON
// takes a NoBody, so a handler that declares it cannot send anything else.
type NoBody struct{}

// Blob is the type of a route that answers with bytes rather than JSON: a PDF,
// a picture, an export file. The generator writes it as the app's `Blob`. The
// handler writes the bytes itself, so nothing is checked against it.
type Blob struct{}

// Also declares another body the route sends under another status, such as
// a 409 that carries the Clients it matched. The generator emits it too.
func (e Endpoint[T]) Also(types ...reflect.Type) Endpoint[T] {
	inner := e.Handler
	e.also = append(slices.Clone(e.also), types...)
	e.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		inner.ServeHTTP(alsoWriter{ResponseWriter: w, types: types}, r)
	})
	return e
}

// Through wraps the handler in middleware without losing the type.
func (e Endpoint[T]) Through(wrap func(http.Handler) http.Handler) Endpoint[T] {
	e.Handler = wrap(e.Handler)
	return e
}

// Bind declares that h answers with T. Whatever h writes through WriteJSON is
// checked against T (and any Also type) as it is written.
func Bind[T any](h http.Handler) Endpoint[T] {
	return Endpoint[T]{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.ServeHTTP(NewReply[T](w), r)
	})}
}

// Respond is Bind for a handler written against the typed writer, where a body
// of any other type does not compile.
func Respond[T any](fn func(w Reply[T], r *http.Request)) Endpoint[T] {
	return Endpoint[T]{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fn(NewReply[T](w), r)
	})}
}

// Typed lifts fn, written against a Reply[T], to the plain handler function a
// handler adapter takes, so each adapter's HandlerOf is one line.
func Typed[T, C any](fn func(w Reply[T], r *http.Request, c C)) func(w http.ResponseWriter, r *http.Request, c C) {
	return func(w http.ResponseWriter, r *http.Request, c C) {
		fn(NewReply[T](w), r, c)
	}
}

// ResponsesOf is the types h declares, or nil for a handler that declares none.
func ResponsesOf(h http.Handler) []reflect.Type {
	if r, ok := h.(Responder); ok {
		return r.Responses()
	}
	return nil
}

// Reply is a ResponseWriter whose success body is a T.
type Reply[T any] struct {
	http.ResponseWriter
}

// NewReply types w to T.
func NewReply[T any](w http.ResponseWriter) Reply[T] {
	return Reply[T]{ResponseWriter: w}
}

// JSON sends status with body v, a T the compiler has checked.
func (r Reply[T]) JSON(status int, v T) {
	writeJSON(r.ResponseWriter, status, v)
}

// Unwrap lets a caller reach the writer underneath, as
// http.ResponseController does.
func (r Reply[T]) Unwrap() http.ResponseWriter { return r.ResponseWriter }

func (r Reply[T]) bodyTypes() []reflect.Type {
	own := []reflect.Type{reflect.TypeFor[T]()}
	if inner, ok := r.ResponseWriter.(bodyTyped); ok {
		return append(own, inner.bodyTypes()...)
	}
	return own
}

type bodyTyped interface {
	bodyTypes() []reflect.Type
}

type alsoWriter struct {
	http.ResponseWriter
	types []reflect.Type
}

// Unwrap lets a caller reach the writer underneath, as
// http.ResponseController does.
func (a alsoWriter) Unwrap() http.ResponseWriter { return a.ResponseWriter }

func (a alsoWriter) bodyTypes() []reflect.Type { return a.types }

func checkBody(w http.ResponseWriter, v any) {
	typed, ok := w.(bodyTyped)
	if !ok {
		return
	}
	allowed := typed.bodyTypes()
	if got := reflect.TypeOf(v); !slices.Contains(allowed, got) {
		panic(fmt.Sprintf("apierr: a route declared to answer with %v encoded %v", allowed, got))
	}
}
