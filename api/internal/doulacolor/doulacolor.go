// Package doulacolor is the fixed set of colors a Practice can give a Doula
// (#4589). A Client's read asks doula_color_on_engagement for one.
package doulacolor

import "slices"

// Color is one of the doula_color enum's values. Empty is no choice: the app
// draws the person in the color it works out from their id.
type Color string

// The colors, in the order the picker offers them.
const (
	Teal       Color = "teal"
	Blue       Color = "blue"
	Green      Color = "green"
	Violet     Color = "violet"
	Olive      Color = "olive"
	Plum       Color = "plum"
	Sand       Color = "sand"
	BoldTeal   Color = "bold-teal"
	BoldBlue   Color = "bold-blue"
	BoldGreen  Color = "bold-green"
	BoldViolet Color = "bold-violet"
	BoldOlive  Color = "bold-olive"
	Brown      Color = "brown"
	Slate      Color = "slate"
)

// All is every color there is.
func All() []Color {
	return []Color{Teal, Blue, Green, Violet, Olive, Plum, Sand, BoldTeal, BoldBlue, BoldGreen, BoldViolet, BoldOlive, Brown, Slate}
}

// IsKnown reports whether c is one of the colors. No choice is not one.
func (c Color) IsKnown() bool {
	return slices.Contains(All(), c)
}
