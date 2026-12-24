package opsapi

import "time"

// ConnectorKey is the operator's key for the connector Claude calls. The key
// itself is shown once, when it is made, and never again.
type ConnectorKey struct {
	MadeAt     time.Time  `json:"madeAt"`
	ExpiresAt  time.Time  `json:"expiresAt"`
	Expired    bool       `json:"expired"`
	LastUsedAt *time.Time `json:"lastUsedAt,omitzero"`
}

// ConnectorKeyView's Key is null while the operator has none that is on.
// Address is where Claude reaches the connector.
type ConnectorKeyView struct {
	Address string        `json:"address"`
	Key     *ConnectorKey `json:"key,omitzero"`
}

type ConnectorKeyMade struct {
	Address   string    `json:"address"`
	Token     string    `json:"token"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type ConnectorKeyMadeDetails struct {
	RequestKey string    `json:"requestKey"`
	ExpiresAt  time.Time `json:"expiresAt"`
}

type ConnectorKeyTurnedOffDetails struct {
	RequestKey string `json:"requestKey"`
}

func (ConnectorKeyMadeDetails) Action() LogAction      { return ActConnectorKeyMade }
func (ConnectorKeyTurnedOffDetails) Action() LogAction { return ActConnectorKeyTurnedOff }
