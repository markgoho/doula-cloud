package contracts

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientip"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/ianazone"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/storedobject"
)

// SignContractRequest is the body of the Client-portal Sign request: what
// the Client supplies -- the typed full legal name and the attestation
// checkbox state -- and which Contract, at which version, the page showed
// (#4240). signed_at and the signer's IP are never accepted from the request
// body; ClientPostSignContractHandler derives both from the request itself.
type SignContractRequest struct {
	FullLegalName string `json:"fullLegalName"`
	Attestation   bool   `json:"attestation"`
	ContractID    string `json:"contractId"`
	Version       int64  `json:"version"`
}

// ContractChangedResponse is the 409 for a signature that names another
// Contract, or another version of it, than the one there is now. Nothing is
// stored. Conflict is the Contract to read again.
type ContractChangedResponse struct {
	Code     apierr.Code      `json:"code"`
	Message  string           `json:"message"`
	Conflict ContractResponse `json:"conflict"`
}

// The refusals a Client meets for what the signature names.
const (
	MsgContractChanged   = "This contract changed since you opened it. Read it again before you sign."
	msgNoContractVersion = "Open this contract again before you sign it."
)

// ClientPostSignContractHandler transitions the Contract for the
// Client-portal caller's Engagement from 'sent' to 'signed' -- the only
// transition it permits; any other current status 409s. The typed full
// legal name and attestation checkbox state come from the request body;
// signed_at (the request's clock.Now) and signer_ip (the caller's remote
// address) are derived here, never trusted from the body, since both are
// part of the ESIGN legal record. As part of the same transition, it
// renders the filled Contract (prose with merge fields substituted, per
// fillProse) and its signature block -- the typed name, signed_at in the
// Practice's zone, and the consent she checked (#2214) -- to PDF and
// uploads it to store before persisting -- the permanent,
// never-re-rendered record of what the Client actually saw and agreed
// to (#71). Mirrors PostSendContractHandler's shape: the status check
// above is what gates the transition; the contracts_client_sign RLS
// policy (00018_contracts_signing.sql) is the backstop that keeps the
// UPDATE itself scoped to a 'sent' Contract on the caller's own Engagement
// even if a future bug skipped that check. Must be mounted behind
// clientauth.Middleware.
func ClientPostSignContractHandler(store objectstore.ObjectStore) apierr.Endpoint[ContractResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[ContractResponse], r *http.Request, c clientauth.Call) {
		var req SignContractRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !requireSigner(w, &req.FullLegalName, req.Attestation) {
			return
		}

		if req.ContractID == "" || req.Version == 0 {
			apierr.WriteError(w, msgNoContractVersion, http.StatusBadRequest)
			return
		}

		ct, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		ct, err := lockForSigning(r.Context(), c.Tx, ct.ID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if ok, refusal := TransitionSign.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}
		out := shownToClient(c.EngagementID, ct)
		if req.ContractID != ct.ID || req.Version != ct.Version {
			apierr.WriteJSON(w, http.StatusConflict, ContractChangedResponse{
				Code: apierr.CodeContractChanged, Message: MsgContractChanged, Conflict: out,
			})
			return
		}

		signer, err := loadSigningEngagement(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests -- clientauth.Middleware has already resolved this Engagement on this c.Tx
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		signedAt := signingInstant(r.Context())

		pdfBytes, err := renderContractPDF(ct.Prose, out.Values, termLines(ct), signer.signature(ct.Version, req.FullLegalName, signedAt, signConsentLine))
		if err != nil {
			// coverage:ignore reason: renderContractPDF only fails on an internal fpdf encoding error, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		objectPath, err := putSignedPDF(r.Context(), c, store, ct.ID, pdfBytes)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE contracts
			 SET status = $1::contract_status, signer_full_name = $2, signer_attestation = $3,
			     signed_at = $4, signer_ip = $5, signed_pdf_object_path = $6
			 WHERE id = $7`,
			string(StatusSigned), req.FullLegalName, req.Attestation, signedAt, clientip.From(r), objectPath, ct.ID,
		); err != nil {
			storedobject.Discard(r.Context(), c.Tx, store, objectPath)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := recordContractSigned(r.Context(), c.Tx, c.EngagementID, ct, signer); err != nil {
			storedobject.Discard(r.Context(), c.Tx, store, objectPath)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// The mail goes out later, from the outbox, so a mail that can't be sent
		// never undoes a signature.
		if err := staffnotice.QueueContractSigned(r.Context(), c.Tx, signer.practiceID, ct.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			storedobject.Discard(r.Context(), c.Tx, store, objectPath)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		out.Status = StatusSigned
		writeClientContract(w, r, c.Tx, http.StatusOK, out)
	}).Also(reflect.TypeFor[ContractChangedResponse]())
}

// requireSigner refuses a signature with no name or no consent. It trims the
// name it is given.
func requireSigner(w http.ResponseWriter, fullLegalName *string, attestation bool) bool {
	*fullLegalName = strings.TrimSpace(*fullLegalName)
	if *fullLegalName == "" || !attestation {
		apierr.WriteError(w, "full legal name and attestation are both required to sign", http.StatusBadRequest)
		return false
	}
	return true
}

// signingInstant is one instant, read once: the same value is printed on the
// PDF and stored as signed_at, so the paper and the record cannot disagree
// (#2214). Postgres keeps microseconds, so the value is cut to them.
func signingInstant(ctx context.Context) time.Time {
	return clock.Now(ctx).Truncate(time.Microsecond)
}

// putSignedPDF stores one signed document of contractID and returns its path.
// The caller saves the row that names it, or calls storedobject.Discard.
func putSignedPDF(ctx context.Context, c clientauth.Call, store objectstore.ObjectStore, contractID string, pdf []byte) (string, error) {
	objectPath := newSignedPDFObjectPath(c.EngagementID, contractID)
	if err := storedobject.Put(ctx, c.Tx, store, objectPath, contentTypePDF, bytes.NewReader(pdf)); err != nil {
		return "", fmt.Errorf("contracts: store signed pdf: %w", err)
	}
	return objectPath, nil
}

// signedVersion is contract_signed's diff.
type signedVersion struct {
	Version int64 `json:"version"`
}

// Row security lets a Client lock a Sent Contract only
// (contracts_client_sign), so no locked row means it has left Sent.
func lockForSigning(ctx context.Context, tx *sql.Tx, contractID string) (contractRow, error) {
	if err := holdOwnRecord(ctx, tx); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return contractRow{}, err
	}
	ct, err := scanContract(tx.QueryRowContext(ctx, contractByIDQuery+lockContractRow, contractID))
	if errors.Is(err, sql.ErrNoRows) {
		return scanContract(tx.QueryRowContext(ctx, contractByIDQuery, contractID))
	}
	return ct, err
}

// holdOwnRecord must run before the Contract is locked: see lockContractRow's
// lock order.
func holdOwnRecord(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `SELECT client_hold_own_record()`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("contracts: hold client record: %w", err)
	}
	return nil
}

// recordContractSigned writes #476's activity row for the Client's own
// signature -- actor_kind 'client' (ADR-0022: "Amara signed the
// Contract" is her act, never a system event), engagementID as
// subject_id. This handler runs behind clientauth.Middleware, which sets
// only app.current_client_id, never app.current_practice_id -- activity's
// RLS policy needs the latter, so activity.ScopedTo widens it as part of
// the one Record call below.
func recordContractSigned(ctx context.Context, tx *sql.Tx, engagementID string, ct contractRow, signer signingEngagement) error {
	if err := activity.RecordOnEngagement(ctx, tx, signer.practiceID, engagementID, activity.ClientActor(signer.clientID), activity.ActionContractSigned, signedVersion{Version: ct.Version}, activity.ScopedTo(signer.practiceID), activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
		return fmt.Errorf("contracts: record contract signed: %w", err)
	}
	return nil
}

// signingEngagement is what the Sign transition reads about the
// Engagement being signed for: whose Practice and whose Client it is, for
// the activity row, and the Practice's own zone, the one the signed PDF
// prints the signing time in (ADR-0036).
type signingEngagement struct {
	practiceID   string
	practiceName string
	clientID     string
	zone         *time.Location
}

func (e signingEngagement) signature(version int64, fullLegalName string, signedAt time.Time, consent string) signature {
	return signature{
		version:       version,
		fullLegalName: fullLegalName,
		signedAt:      signedAt.In(e.zone), //nolint:forbidigo // the signed PDF prints the clock time
		consent:       consent,
	}
}

// loadSigningEngagement reads signingEngagement on the Client-portal tx.
// practices carries no row-level security of its own (practicetimezone.Load),
// so the join reads the zone under the client-tier session the same way
// plans.loadMasthead does.
func loadSigningEngagement(ctx context.Context, tx *sql.Tx, engagementID string) (signingEngagement, error) {
	var (
		out      signingEngagement
		zoneName string
	)
	if err := tx.QueryRowContext(ctx,
		`SELECT e.practice_id, p.name, e.client_id, p.timezone
		 FROM engagements e JOIN practices p ON p.id = e.practice_id
		 WHERE e.id = $1`, engagementID,
	).Scan(&out.practiceID, &out.practiceName, &out.clientID, &zoneName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return signingEngagement{}, fmt.Errorf("contracts: resolve engagement for signing: %w", err)
	}
	zone, err := ianazone.Parse(zoneName)
	if err != nil {
		// coverage:ignore reason: practices.timezone is only ever written through ianazone.Parse
		return signingEngagement{}, fmt.Errorf("contracts: load practice zone for signing: %w", err)
	}
	out.zone = zone
	return out, nil
}
