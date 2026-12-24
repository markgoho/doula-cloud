package contracts

import (
	"regexp"
	"strings"
)

// termsKind is what one line of a Practice's terms is laid out as.
type termsKind int

const (
	termsParagraph termsKind = iota
	termsHeading
	termsBullet
)

type termsBlock struct {
	kind termsKind
	text string
}

const headingMarker = "## "

var bulletMarkers = []string{"• ", "- "}

// termsBlocks reads the layout out of a Practice's terms: a line opening
// with "## " is a section's title, one opening with "• " or "- " is a
// bullet, and every other line with words in it is a paragraph. Mirrors
// termsBlocks in app/src/lib/contractProse.ts, so the signed PDF is laid out
// as the Client read it.
func termsBlocks(prose string) []termsBlock {
	var blocks []termsBlock
	for line := range strings.SplitSeq(strings.ReplaceAll(prose, "\r", ""), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		blocks = append(blocks, termsLine(line))
	}
	return blocks
}

func termsLine(line string) termsBlock {
	if title, ok := strings.CutPrefix(line, headingMarker); ok {
		return termsBlock{termsHeading, strings.TrimSpace(title)}
	}
	for _, marker := range bulletMarkers {
		if item, ok := strings.CutPrefix(line, marker); ok {
			return termsBlock{termsBullet, strings.TrimSpace(item)}
		}
	}
	return termsBlock{termsParagraph, line}
}

// blankPattern finds a place left to fill in: words in square brackets, or a
// run of underscores. Mirrors blankPattern in app/src/lib/contractProse.ts.
var blankPattern = regexp.MustCompile(`\[[^\[\]\n]*\]|_{3,}`)

// firstBlank is the first place in the terms still to be filled in, and the
// title of the section it is in, empty above the first section.
func firstBlank(prose string) (blank, section string, found bool) {
	for _, block := range termsBlocks(prose) {
		if block.kind == termsHeading {
			section = block.text
		}
		// A merge field's own key can hold underscores.
		if blank := blankPattern.FindString(mergeFieldPattern.ReplaceAllString(block.text, " ")); blank != "" {
			return blank, section, true
		}
	}
	return "", "", false
}
