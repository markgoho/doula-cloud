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
// field of Of is the same in all of them. An empty Payload makes it flat.
type Union struct {
	Of       reflect.Type
	Tag      string
	Payload  string
	Variants []Variant
}

// Variant is one member of a Union. A nil Payload, or a struct with no
// fields, is a payload with nothing in it.
//
// A Union with no Payload field is flat: the struct's own fields sit beside
// the tag, and a variant names the ones it carries. Fields are always sent in
// that variant, Maybe ones may be left out, and any other field the union
// does not share is absent from it.
//
// A Variant with a Type is that struct's fields beside the tag, in place of
// Of's own: a variant that sends less than the rest is a type of its own, so
// it cannot be read as holding what it does not send. A Union with such a
// variant is typed, every variant is whole, and a variant without a Type is
// Of itself.
type Variant struct {
	Tag     string
	Payload reflect.Type
	Fields  []string
	Maybe   []string
	Type    reflect.Type
}

const emptyPayload = "Record<string, never>"

// isVariantType is whether t is the struct of one of a union's variants, which
// the union already renders, so it is not a body of its own beside it.
func (g *Generator) isVariantType(t reflect.Type) bool {
	return slices.ContainsFunc(g.Unions, func(u Union) bool {
		return slices.ContainsFunc(u.Variants, func(v Variant) bool { return v.Type == t })
	})
}

func (g *Generator) unionOf(t reflect.Type) (Union, bool) {
	for _, u := range g.Unions {
		if u.Of == t {
			return u, true
		}
	}
	return Union{}, false
}

func (g *Generator) unionRef(name string, t reflect.Type, u Union) (string, error) {
	shared, own, err := g.unionParts(t, u)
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
		lines, err := own(v)
		if err != nil {
			return "", err
		}
		member := name + pascal(v.Tag)
		if _, taken := g.decls[member]; taken {
			return "", fmt.Errorf("%w: %s is already declared", errUnsupported, member)
		}
		var decl strings.Builder
		fmt.Fprintf(&decl, "export interface %s {\n", member)
		for _, f := range slices.Concat(shared, []string{quoteName(u.Tag) + ": '" + v.Tag + "'"}, lines) {
			decl.WriteString("\t" + f + ";\n")
		}
		decl.WriteString("}\n")
		g.decls[member] = decl.String()
		members = append(members, member)
	}
	g.decls[name] = "export type " + name + " = " + strings.Join(members, " | ") + ";\n"
	return name, nil
}

// unionParts is the lines every variant of u shares, and a function giving the
// lines one variant adds after its tag: its payload, or for a flat union the
// fields it carries.
func (g *Generator) unionParts(t reflect.Type, u Union) ([]string, func(Variant) ([]string, error), error) {
	if slices.ContainsFunc(u.Variants, func(v Variant) bool { return v.Type != nil }) {
		return g.typedParts(t, u)
	}
	if u.Payload == "" {
		return g.flatParts(t, u)
	}
	for _, member := range []string{u.Tag, u.Payload} {
		if !hasJSONName(t, member) {
			return nil, nil, fmt.Errorf("%w: %s has no field %q for its union", errUnsupported, t, member)
		}
	}
	shared, err := g.fields(t, u.Tag, u.Payload)
	if err != nil {
		return nil, nil, err
	}
	return shared, func(v Variant) ([]string, error) {
		payload, err := g.payloadRef(v.Payload)
		if err != nil {
			return nil, fmt.Errorf("%s %q: %w", t, v.Tag, err)
		}
		return []string{quoteName(u.Payload) + ": " + payload}, nil
	}, nil
}

func (g *Generator) typedParts(t reflect.Type, u Union) ([]string, func(Variant) ([]string, error), error) {
	if !hasJSONName(t, u.Tag) {
		return nil, nil, fmt.Errorf("%w: %s has no field %q for its union", errUnsupported, t, u.Tag)
	}
	return nil, func(v Variant) ([]string, error) {
		of := t
		if v.Type != nil {
			of = v.Type
			if !hasJSONName(of, u.Tag) {
				return nil, fmt.Errorf("%w: %s has no field %q for the variant %q", errUnsupported, of, u.Tag, v.Tag)
			}
		}
		return g.fieldsOf(of, func(field string) fieldMode {
			if field == u.Tag {
				return fieldLeft
			}
			return fieldAsTagged
		})
	}, nil
}

func (g *Generator) flatParts(t reflect.Type, u Union) ([]string, func(Variant) ([]string, error), error) {
	if !hasJSONName(t, u.Tag) {
		return nil, nil, fmt.Errorf("%w: %s has no field %q for its union", errUnsupported, t, u.Tag)
	}
	carried := map[string]bool{u.Tag: true}
	for _, v := range u.Variants {
		for _, field := range slices.Concat(v.Fields, v.Maybe) {
			if field == u.Tag || !hasJSONName(t, field) {
				return nil, nil, fmt.Errorf("%w: %s has no field %q for the variant %q", errUnsupported, t, field, v.Tag)
			}
			carried[field] = true
		}
	}
	shared, err := g.fieldsOf(t, func(field string) fieldMode {
		if carried[field] {
			return fieldLeft
		}
		return fieldAsTagged
	})
	if err != nil {
		return nil, nil, err
	}
	return shared, func(v Variant) ([]string, error) {
		return g.fieldsOf(t, func(field string) fieldMode {
			switch {
			case slices.Contains(v.Fields, field):
				return fieldAlways
			case slices.Contains(v.Maybe, field):
				return fieldMaybe
			default:
				return fieldLeft
			}
		})
	}, nil
}

func (g *Generator) payloadRef(t reflect.Type) (string, error) {
	if t == nil || (t.Kind() == reflect.Struct && t.NumField() == 0) {
		return emptyPayload, nil
	}
	return g.body(t)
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
