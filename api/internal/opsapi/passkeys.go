package opsapi

import (
	"encoding/json/jsontext"
	"time"
)

// PasskeyChallenge is one try at using or adding a passkey: the options the
// browser's own passkey call takes, and the ID its answer is sent back under.
type PasskeyChallenge struct {
	ID      string         `json:"id"`
	Options jsontext.Value `json:"options,omitzero"`
}

// Passkey is one of the signed-in operator's passkeys.
type Passkey struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	AddedAt    time.Time  `json:"addedAt"`
	LastUsedAt *time.Time `json:"lastUsedAt,omitzero"`
}

// PasskeyList is the signed-in operator's passkeys, the oldest first.
type PasskeyList struct {
	Passkeys []Passkey `json:"passkeys"`
}

type PasskeyAddedDetails struct {
	RequestKey string `json:"requestKey"`
	Name       string `json:"name"`
}

type PasskeyRemovedDetails struct {
	RequestKey string `json:"requestKey"`
	Name       string `json:"name"`
}

func (PasskeyAddedDetails) Action() LogAction   { return ActPasskeyAdded }
func (PasskeyRemovedDetails) Action() LogAction { return ActPasskeyRemoved }
