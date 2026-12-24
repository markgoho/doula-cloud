package opsapi

import "doula-cloud/api/internal/flag"

// FlagRow is one registered Flag on the Flags list.
type FlagRow struct {
	Key           flag.Key `json:"key"`
	Description   string   `json:"description"`
	Issue         int      `json:"issue"`
	OnForEveryone bool     `json:"onForEveryone"`
	PracticeCount int      `json:"practiceCount"`
	SegmentCount  int      `json:"segmentCount"`
}

type FlagList struct {
	Items []FlagRow `json:"items"`
}

// ListedPractice is a Practice a Flag or a Segment lists by id.
type ListedPractice struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Deleted bool   `json:"deleted"`
}

// FlagView is one Flag's screen. OtherSegments are the ones it could be
// turned on for next.
type FlagView struct {
	Key           flag.Key         `json:"key"`
	Description   string           `json:"description"`
	Issue         int              `json:"issue"`
	OnForEveryone bool             `json:"onForEveryone"`
	Practices     []ListedPractice `json:"practices"`
	Segments      []SegmentRow     `json:"segments"`
	OtherSegments []SegmentRow     `json:"otherSegments"`
}

// SegmentRow is one Segment, with the keys of the registered Flags that list
// it.
type SegmentRow struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	PracticeCount int        `json:"practiceCount"`
	Flags         []flag.Key `json:"flags"`
}

type SegmentList struct {
	Items []SegmentRow `json:"items"`
}

type SegmentView struct {
	ID        string           `json:"id"`
	Name      string           `json:"name"`
	Flags     []flag.Key       `json:"flags"`
	Practices []ListedPractice `json:"practices"`
}

type SegmentDeleted struct {
	Name string `json:"name"`
}

// FlagEveryoneChangedDetails says what the Flag became. A change to what it
// already was is refused, so what it was before is the other value.
type FlagEveryoneChangedDetails struct {
	RequestKey string `json:"requestKey"`
	Flag       string `json:"flag"`
	On         bool   `json:"on"`
}

// FlagPracticeChangedDetails goes with the Practice as the act's subject.
type FlagPracticeChangedDetails struct {
	RequestKey string `json:"requestKey"`
	Flag       string `json:"flag"`
	On         bool   `json:"on"`
}

// FlagSegmentChangedDetails keeps the Segment's name as it was, since a
// Segment can be renamed or deleted afterward.
type FlagSegmentChangedDetails struct {
	RequestKey  string `json:"requestKey"`
	Flag        string `json:"flag"`
	SegmentID   string `json:"segmentId"`
	SegmentName string `json:"segmentName"`
	On          bool   `json:"on"`
}

type SegmentCreatedDetails struct {
	RequestKey string `json:"requestKey"`
	SegmentID  string `json:"segmentId"`
	Name       string `json:"name"`
}

type SegmentRenamedDetails struct {
	RequestKey string `json:"requestKey"`
	SegmentID  string `json:"segmentId"`
	Before     string `json:"before"`
	Name       string `json:"name"`
}

// SegmentPracticeChangedDetails goes with the Practice as the act's subject.
type SegmentPracticeChangedDetails struct {
	RequestKey  string `json:"requestKey"`
	SegmentID   string `json:"segmentId"`
	SegmentName string `json:"segmentName"`
	In          bool   `json:"in"`
}

// SegmentDeletedDetails keeps who was in the Segment, which nothing else
// holds once it is gone.
type SegmentDeletedDetails struct {
	RequestKey  string   `json:"requestKey"`
	SegmentID   string   `json:"segmentId"`
	Name        string   `json:"name"`
	PracticeIDs []string `json:"practiceIds"`
}

func (FlagEveryoneChangedDetails) Action() LogAction    { return ActFlagEveryoneChanged }
func (FlagPracticeChangedDetails) Action() LogAction    { return ActFlagPracticeChanged }
func (FlagSegmentChangedDetails) Action() LogAction     { return ActFlagSegmentChanged }
func (SegmentCreatedDetails) Action() LogAction         { return ActSegmentCreated }
func (SegmentRenamedDetails) Action() LogAction         { return ActSegmentRenamed }
func (SegmentPracticeChangedDetails) Action() LogAction { return ActSegmentPracticeChanged }
func (SegmentDeletedDetails) Action() LogAction         { return ActSegmentDeleted }
