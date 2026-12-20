package tsgen

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
)

// Union renders the struct Of as one TypeScript interface per variant, joined
// into a union a reader narrows on Tag. In each variant the Tag field is the
// variant's own string and the Payload field is its own type; every other
// field of Of is the same in all of them.
type Union struct {
	Of       reflect.Type
	Tag      string
	Payload  string
	Variants []Variant
}

// Variant is one member of a Union. A nil Payload, or a struct with no
// fields, is a payload with nothing in it.
type Variant struct {
	Tag     string
	Payload reflect.Type
}

const emptyPayload = "Record<string, never>"

func (g *Generator) unionOf(t reflect.Type) (Union, bool) {
	for _, u := range g.Unions {
		if u.Of == t {
			return u, true
		}
	}
	return Union{}, false
}

func (g *Generator) unionRef(name string, t reflect.Type, u Union) (string, error) {
	for _, member := range []string{u.Tag, u.Payload} {
		if !hasJSONName(t, member) {
			return "", fmt.Errorf("%w: %s has no field %q for its union", errUnsupported, t, member)
		}
	}
	shared, err := g.fields(t, u.Tag, u.Payload)
	if err != nil {
		return "", err
	}
	members := make([]string, 0, len(u.Variants))
	seen := map[string]bool{}
	for _, v := range u.Variants {
		if seen[v.Tag] {
			return "", fmt.Errorf("%w: the union %s has the tag %q twice", errUnsupported, name, v.Tag)
		}
		seen[v.Tag] = true
		payload, err := g.payloadRef(v.Payload)
		if err != nil {
			return "", fmt.Errorf("%s %q: %w", t, v.Tag, err)
		}
		member := name + pascal(v.Tag)
		if _, taken := g.decls[member]; taken {
			return "", fmt.Errorf("%w: %s is already declared", errUnsupported, member)
		}
		var decl strings.Builder
		fmt.Fprintf(&decl, "export interface %s {\n", member)
		for _, f := range shared {
			decl.WriteString("\t" + f + ";\n")
		}
		decl.WriteString("\t" + quoteName(u.Tag) + ": '" + v.Tag + "';\n")
		decl.WriteString("\t" + quoteName(u.Payload) + ": " + payload + ";\n")
		decl.WriteString("}\n")
		g.decls[member] = decl.String()
		members = append(members, member)
	}
	g.decls[name] = "export type " + name + " = " + strings.Join(members, " | ") + ";\n"
	return name, nil
}

func (g *Generator) payloadRef(t reflect.Type) (string, error) {
	if t == nil || (t.Kind() == reflect.Struct && t.NumField() == 0) {
		return emptyPayload, nil
	}
	return g.ref(t)
}

func hasJSONName(t reflect.Type, name string) bool {
	return slices.ContainsFunc(slices.Collect(t.Fields()), func(f reflect.StructField) bool {
		tag := parseTag(f.Tag.Get("json"))
		return !tag.skip && tag.name == name
	})
}

func pascal(tag string) string {
	var out strings.Builder
	for word := range strings.SplitSeq(tag, "_") {
		if word != "" {
			out.WriteString(strings.ToUpper(word[:1]) + word[1:])
		}
	}
	return out.String()
}
