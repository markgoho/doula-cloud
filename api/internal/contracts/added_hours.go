package contracts

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/contractnotice"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/engagementstatus"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"

	"github.com/google/uuid"
)

// AddedHoursState is where hours added to a signed Contract stand.
type AddedHoursState string

// The three states, matching contract_added_hours_state.
const (
	AddedHoursWaiting   AddedHoursState = "waiting"
	AddedHoursAgreed    AddedHoursState = "agreed"
	AddedHoursWithdrawn AddedHoursState = "withdrawn"
)

// AddedHours are care added to a signed Contract, as it was stored when Staff
// added it: hours at their rates (#4284), or, on a Contract not sold by the
// hour, a Description of care at one price (ADR-0090), which has no Minutes.
// Beside either are its price and the Contract's price before and after. The
// money is absent for a contractor (ADR-0008). A Client is not told who added
// it, and is given none that was withdrawn.
type AddedHours struct {
	ID                        string              `json:"id"`
	State                     AddedHoursState     `json:"state"`
	Description               string              `json:"description,omitzero"`
	Minutes                   *int64              `json:"minutes,omitzero"`
	OvernightMinutes          *int64              `json:"overnightMinutes,omitzero"`
	HourlyCents               *int64              `json:"hourlyCents,omitzero"`
	OvernightHourlyCents      *int64              `json:"overnightHourlyCents,omitzero"`
	AmountCents               *int64              `json:"amountCents,omitzero"`
	ContractAmountBeforeCents *int64              `json:"contractAmountBeforeCents,omitzero"`
	ContractAmountAfterCents  *int64              `json:"contractAmountAfterCents,omitzero"`
	Added                     activitypage.Stamp  `json:"added"`
	Withdrawn                 *activitypage.Stamp `json:"withdrawn,omitzero"`
	WithdrawnByErasure        bool                `json:"withdrawnByErasure,omitzero"`
	// Agreed is when the Client signed, By the name typed to sign.
	Agreed *activitypage.Stamp `json:"agreed,omitzero"`
	// Terms are the lines the Client reads and the signed record prints.
	Terms []carehours.Term `json:"terms"`
}

func (a AddedHours) hours() carehours.Hours {
	return carehours.Hours{Minutes: a.Minutes, OvernightMinutes: a.OvernightMinutes, HourlyCents: a.HourlyCents, OvernightHourlyCents: a.OvernightHourlyCents}
}

func withoutMoney(added []AddedHours) []AddedHours {
	added = slices.Clone(added)
	for i := range added {
		a := &added[i]
		a.Terms = whatIsAdded(*a, false)
		a.HourlyCents, a.OvernightHourlyCents, a.AmountCents = nil, nil, nil
		a.ContractAmountBeforeCents, a.ContractAmountAfterCents = nil, nil
	}
	return added
}

// listAddedHours reads the hours added to engagementID's current Contract,
// oldest first.
func listAddedHours(ctx context.Context, tx *sql.Tx, engagementID string, forClient bool) ([]AddedHours, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT h.id, h.state, COALESCE(h.description, ''), h.minutes, h.overnight_minutes, h.hourly_cents, h.overnight_hourly_cents, h.amount_cents,
		        h.contract_amount_before_cents, h.contract_amount_after_cents,
		        h.added_at, CASE WHEN $2 THEN '' ELSE COALESCE(a.name, $3) END,
		        h.withdrawn_at, CASE WHEN h.withdrawn_by IS NULL THEN '' ELSE COALESCE(w.name, $3) END, h.withdrawn_by_erasure, h.signed_at, COALESCE(h.signer_full_name, '')
		   FROM contract_added_hours h
		   LEFT JOIN staff a ON a.id = h.added_by AND a.deleted_at IS NULL
		   LEFT JOIN staff w ON w.id = h.withdrawn_by AND w.deleted_at IS NULL
		  WHERE h.contract_id = (SELECT id FROM contracts WHERE engagement_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1)
		    AND NOT ($2 AND h.state = 'withdrawn')
		  ORDER BY h.added_at, h.id`, engagementID, forClient, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: list added hours: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []AddedHours
	for rows.Next() {
		var (
			a                     AddedHours
			withdrawnAt, signedAt sql.NullTime
			withdrawnBy, signer   string
		)
		if err := rows.Scan(&a.ID, &a.State, &a.Description, &a.Minutes, &a.OvernightMinutes, &a.HourlyCents, &a.OvernightHourlyCents, &a.AmountCents,
			&a.ContractAmountBeforeCents, &a.ContractAmountAfterCents,
			&a.Added.At, &a.Added.By, &withdrawnAt, &withdrawnBy, &a.WithdrawnByErasure, &signedAt, &signer); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("contracts: scan added hours: %w", err)
		}
		if withdrawnAt.Valid {
			a.Withdrawn = &activitypage.Stamp{At: withdrawnAt.Time, By: withdrawnBy}
		}
		if signedAt.Valid {
			a.Agreed = &activitypage.Stamp{At: signedAt.Time, By: signer}
		}
		a.Terms = addedHoursTerms(a)
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: iterate added hours: %w", err)
	}
	return out, nil
}

// waitingHours is the addition waiting for the Client, or nil.
func waitingHours(ctx context.Context, tx *sql.Tx, engagementID string, forClient bool) (*AddedHours, error) {
	added, err := listAddedHours(ctx, tx, engagementID, forClient)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if i := slices.IndexFunc(added, func(a AddedHours) bool { return a.State == AddedHoursWaiting }); i >= 0 {
		return &added[i], nil
	}
	return nil, nil //nolint:nilnil // nothing waiting is an answer, not a failure
}

// PostAddedHoursRequest is the care to add. With AmountCents it is care at
// one price, and Description says what it is. Without, it is hours, at the
// rates given, or at the Contract's own where it is sold by the hour.
// ContractAmountCents is the Contract's price the form worked its new total
// from: when it is no longer that, nothing is added.
type PostAddedHoursRequest struct {
	Description          string `json:"description,omitzero"`
	AmountCents          *int64 `json:"amountCents,omitzero"`
	Minutes              *int64 `json:"minutes,omitzero"`
	OvernightMinutes     *int64 `json:"overnightMinutes,omitzero"`
	HourlyCents          *int64 `json:"hourlyCents,omitzero"`
	OvernightHourlyCents *int64 `json:"overnightHourlyCents,omitzero"`
	ContractAmountCents  int64  `json:"contractAmountCents"`
}

// maxDescription is contract_added_hours_shape's own limit.
const maxDescription = 200

const fieldDescription = "description"

// The refusals for adding hours and for withdrawing them.
const (
	msgHoursCareEnded   = "This care has ended. An Owner or Admin can reopen it, then add to the Contract."
	msgHoursPriceMoved  = "The price of this Contract changed while you had it open. Check the new price and try again."
	msgHoursAlreadyWait = "Care added to this Contract is already waiting for the Client. Withdraw it first to add more."
	msgHoursNotWaiting  = "This isn't waiting for the Client, so you can't withdraw it."
	msgNoSuchHours      = "Nothing like that was added to this Contract"
	msgPastTheYear      = "It's more than a year since the birth. Add new care for this Client instead."
	msgSayWhatIsAdded   = "Say what you're adding, such as Postpartum package, 5 visits"
	msgDescriptionLong  = "Use 200 characters or fewer"

	msgHoursNotInvited     = "This Client hasn't been invited to the portal yet, so can't agree to more care. Send a portal invite first."
	msgHoursNoPortalAccess = "This Client can't open the portal, so can't agree to more care. Check the portal invite first."
)

func addedHoursPortalRefusal(access *portalinvite.Access) string {
	if access == nil {
		return msgHoursNotInvited
	}
	return msgHoursNoPortalAccess
}

// requireCareForHours holds the Engagement against a completion for the rest
// of tx, and refuses one that has ended, or whose birth is more than a year
// past (engagementkind.CareDaysAfterBirth). It comes between the Client and the
// Contract in lockContractRow's order.
func requireCareForHours(w http.ResponseWriter, r *http.Request, c staffauth.Call) bool {
	if err := holdPracticeAndClient(r.Context(), c.Tx, c.EngagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if !clientstanding.ActAddHours.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
		return false
	}
	var status engagementstatus.Status
	var isPastTheYear bool
	today, err := practicetimezone.Today(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if err := c.Tx.QueryRowContext(r.Context(),
		`SELECT status, COALESCE(pregnancy_ended_on + $2::int < $3::date, false) FROM engagements WHERE id = $1 FOR SHARE`,
		c.EngagementID, engagementkind.CareDaysAfterBirth, string(today),
	).Scan(&status, &isPastTheYear); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- staffauth.Engagement already proved the Engagement exists
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if status == engagementstatus.Completed {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgHoursCareEnded, nil)
		return false
	}
	if isPastTheYear {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgPastTheYear, nil)
		return false
	}
	return true
}

// askedAddition reads what req adds to ct. Hours added to a Contract sold by
// the hour take its own rates, whatever the rate card says today. Any other
// Contract takes the rates the request gives, or one price.
func askedAddition(req PostAddedHoursRequest, ct contractRow) (AddedHours, *termsRefusal) {
	rates := ct.Hours
	if !ct.Hours.ByTheHour() {
		if req.AmountCents != nil {
			return askedAtOnePrice(req)
		}
		rates = carehours.Hours{HourlyCents: req.HourlyCents, OvernightHourlyCents: req.OvernightHourlyCents}
		switch {
		case rates.HourlyCents == nil || !carehours.ValidRate(*rates.HourlyCents):
			return AddedHours{}, badTerm(fieldHourlyCents, carehours.MsgRate)
		case rates.OvernightHourlyCents != nil && !carehours.ValidRate(*rates.OvernightHourlyCents):
			return AddedHours{}, badTerm(fieldOvernightCents, carehours.MsgRate)
		}
	}
	hours, refusal := askedMinutes(&ContractTerms{Minutes: req.Minutes, OvernightMinutes: req.OvernightMinutes}, rates)
	return AddedHours{Minutes: hours.Minutes, OvernightMinutes: hours.OvernightMinutes, HourlyCents: hours.HourlyCents, OvernightHourlyCents: hours.OvernightHourlyCents}, refusal
}

func askedAtOnePrice(req PostAddedHoursRequest) (AddedHours, *termsRefusal) {
	description := strings.TrimSpace(req.Description)
	switch {
	case description == "":
		return AddedHours{}, badTerm(fieldDescription, msgSayWhatIsAdded)
	case utf8.RuneCountInString(description) > maxDescription:
		return AddedHours{}, badTerm(fieldDescription, msgDescriptionLong)
	case *req.AmountCents <= 0:
		return AddedHours{}, badTerm(fieldAmountCents, msgPriceAmount)
	}
	return AddedHours{Description: description, AmountCents: req.AmountCents}, nil
}

// PostAddedHoursHandler adds care to :engagementId's signed Contract, for the
// Client to agree to in the portal (#4284, ADR-0090). It spends no Credit: it
// is more care for the one birth. Hours are priced as the difference between
// two totals on a Contract sold by the hour (ADR-0084), and what is added is
// stored with its price: nothing works it out again.
// The Contract does not change until the Client signs. One addition waits at a
// time. Owner and Admin only, declared at the mount.
func PostAddedHoursHandler() apierr.Endpoint[ContractResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call) {
		var req PostAddedHoursRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !requireCareForHours(w, r, c) {
			return
		}
		ct, ok := requireLockedContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		if ok, refusal := TransitionAddHours.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}
		added, refusal := askedAddition(req, ct)
		if refusal != nil {
			refusal.write(w)
			return
		}
		if !requirePortalAccess(w, r, c, addedHoursPortalRefusal) {
			return
		}
		if req.ContractAmountCents != ct.AmountCents {
			refuseChangedContract(w, c, ct, msgHoursPriceMoved)
			return
		}
		waiting, err := waitingHours(r.Context(), c.Tx, c.EngagementID, false)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if waiting != nil {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgHoursAlreadyWait, nil)
			return
		}
		amountCents, err := priceOfAddition(r.Context(), c.Tx, c.EngagementID, ct, added)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, description, minutes, overnight_minutes, hourly_cents, overnight_hourly_cents,
			     amount_cents, contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
			 VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
			c.PracticeID, c.EngagementID, ct.ID, added.Description, added.Minutes, added.OvernightMinutes, added.HourlyCents, added.OvernightHourlyCents,
			amountCents, ct.AmountCents, ct.AmountCents+amountCents, c.StaffID, clock.Now(r.Context()),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := errors.Join(
			recordAddedHours(r.Context(), c.Tx, c.PracticeID, c.EngagementID, ct.ID, activity.StaffActor(c.StaffID), activity.ActionContractHoursAdded, added.hours()),
			contractnotice.Queue(r.Context(), c.Tx, c.PracticeID, ct.ID, contractnotice.KindHoursAdded, c.StaffID),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		viewContract(w, r, c, http.StatusCreated, ct)
	}, staffauth.Engagement()).Also(reflect.TypeFor[ContractChangedResponse]())
}

func refuseChangedContract(w http.ResponseWriter, c staffauth.Call, ct contractRow, message string) {
	apierr.WriteJSON(w, http.StatusConflict, ContractChangedResponse{
		Code: apierr.CodeContractChanged, Message: message, Conflict: shapeForReader(c.Reader, contractBody(c.EngagementID, ct)),
	})
}

// priceOfAddition is what added adds to the price of ct.
func priceOfAddition(ctx context.Context, tx *sql.Tx, engagementID string, ct contractRow, added AddedHours) (int64, error) {
	switch {
	case added.AmountCents != nil:
		return *added.AmountCents, nil
	case !ct.Hours.ByTheHour():
		return added.hours().Price(), nil
	}
	return priceOfMore(ctx, tx, engagementID, added.hours())
}

// priceOfMore is what more adds to the price of everything bought so far, so
// that hours added in two parts cost what adding them at once does.
func priceOfMore(ctx context.Context, tx *sql.Tx, engagementID string, more carehours.Hours) (int64, error) {
	var bought, boughtOvernight int64
	if err := tx.QueryRowContext(ctx, `SELECT minutes, overnight_minutes FROM engagement_hours_bought($1)`, engagementID).Scan(&bought, &boughtOvernight); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- the caller holds this Engagement's signed hourly Contract
		return 0, fmt.Errorf("contracts: read hours bought: %w", err)
	}
	before, after := more, more
	daytime := bought + *more.Minutes
	before.Minutes, after.Minutes = &bought, &daytime
	if more.OvernightMinutes != nil {
		overnight := boughtOvernight + *more.OvernightMinutes
		before.OvernightMinutes, after.OvernightMinutes = &boughtOvernight, &overnight
	}
	return after.Price() - before.Price(), nil
}

func recordAddedHours(ctx context.Context, tx *sql.Tx, practiceID, engagementID, contractID string, by activity.Actor, action activity.EngagementAction, added carehours.Hours) error {
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, by, action,
		activity.AddedHoursDiff{Minutes: added.Minutes, OvernightMinutes: added.OvernightMinutes},
		activity.ScopedTo(practiceID), activity.About(activity.DiffKeyContractID, contractID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("contracts: record added hours: %w", err)
	}
	return nil
}

// PostWithdrawAddedHoursHandler takes back hours the Client has not agreed to.
// It locks the Contract first, as signing does, so one of the two wins whole.
// It is an ending, so it asks nothing of the Client's standing. Owner and
// Admin only, declared at the mount.
func PostWithdrawAddedHoursHandler() apierr.Endpoint[ContractResponse] {
	return lockedContractHandler(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow) {
		id := r.PathValue("addedHoursId")
		if uuid.Validate(id) != nil {
			apierr.WriteError(w, msgNoSuchHours, http.StatusBadRequest)
			return
		}
		withdrawn, err := withdrawHours(r.Context(), c.Tx, c.PracticeID, c.EngagementID, c.StaffID, id)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !withdrawn {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgHoursNotWaiting, nil)
			return
		}
		viewContract(w, r, c, http.StatusOK, ct)
	}, staffauth.Engagement())
}

// WithdrawHoursOnCompletion takes back hours still waiting when care is
// completed: nobody is asked to buy more of it.
func WithdrawHoursOnCompletion(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string) error {
	return withdrawWaitingHours(ctx, tx, practiceID, engagementID, staffID)
}

func withdrawWaitingHours(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string) error {
	_, err := withdrawHours(ctx, tx, practiceID, engagementID, staffID, "")
	return err
}

// withdrawHours withdraws the addition onlyID, or whichever waits where it is
// empty, and reports whether there was one.
func withdrawHours(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID, onlyID string) (bool, error) {
	var (
		contractID string
		hours      carehours.Hours
	)
	err := tx.QueryRowContext(ctx,
		`UPDATE contract_added_hours SET state = 'withdrawn', withdrawn_by = $2, withdrawn_at = $3
		  WHERE engagement_id = $1 AND state = 'waiting' AND ($4 = '' OR id::text = $4)
		  RETURNING contract_id, minutes, overnight_minutes`,
		engagementID, staffID, clock.Now(ctx), onlyID,
	).Scan(&contractID, &hours.Minutes, &hours.OvernightMinutes)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("contracts: withdraw added hours: %w", err)
	}
	return true, recordAddedHours(ctx, tx, practiceID, engagementID, contractID, activity.StaffActor(staffID), activity.ActionContractHoursWithdrawn, hours)
}
