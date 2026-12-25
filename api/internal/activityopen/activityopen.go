// Package activityopen says, for one Staff reader, what each Activity entry
// opens and which of its values it carries (#3623). An entry opens a thing
// only when the reader's own read of that thing would answer: the same
// role its route is mounted with, the same predicate its handler asks, and
// a thing that is still there. It is decided for a page of entries at
// once, one query per kind of thing, never one per entry.
package activityopen

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitygate"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

// The types Resolve speaks are activitypage's.
type (
	// Opens is what an entry opens for its reader.
	Opens = activitypage.Opens
	// Detail is what an entry says, as values.
	Detail = activitypage.Detail
	// Entry is one entry as Resolve reads it.
	Entry = activitypage.OpenEntry
	// Said is what Resolve says of one entry.
	Said = activitypage.Said
)

type pending struct {
	kind  activity.Kind
	diff  map[string]jsontext.Value
	opens *Opens
}

// Resolve decides, for reader, what every entry opens and carries, in
// entries' order.
func Resolve(ctx context.Context, tx *sql.Tx, reader staffauth.Reader, entries []Entry) ([]Said, error) {
	work := make([]pending, len(entries))
	var engagementIDs, clientIDs []string
	for i, e := range entries {
		kind, ok := activity.KindOf(e.SubjectKind, e.Action)
		if !ok {
			continue
		}
		work[i] = pending{kind: kind, diff: readDiff(e.Diff)}
		switch e.SubjectKind {
		case activity.SubjectEngagement:
			engagementIDs = append(engagementIDs, e.SubjectID)
		case activity.SubjectClient:
			clientIDs = append(clientIDs, e.SubjectID)
		}
	}
	facts, err := readEngagements(ctx, tx, engagementIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	erasedClients, err := readErasedClients(ctx, tx, clientIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}

	var c candidates
	for i, e := range entries {
		if work[i].kind.Subject == "" || erased(e, facts, erasedClients) {
			continue
		}
		work[i].opens = candidate(reader, e, work[i].kind, work[i].diff, facts)
		c.note(work[i].opens)
	}
	found, err := c.find(ctx, tx)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	opened, err := openSealed(ctx, tx, entries, work, facts)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	reasons, err := readDeclineReasons(ctx, tx, work)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	names, err := readNames(ctx, tx, doulaIDs(entries, work, facts, erasedClients))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}

	people, err := readSupportPeople(ctx, tx, work)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}

	said := make([]Said, len(entries))
	for i, e := range entries {
		if work[i].kind.Subject == "" || erased(e, facts, erasedClients) {
			continue
		}
		if work[i].opens != nil && found.has(work[i].opens) {
			said[i].Opens = work[i].opens
		}
		said[i].Detail = detail(work[i].kind, work[i].diff, names)
		switch e.Action {
		case string(activity.ActionSuperbillVoided):
			said[i].Detail = voidReason(work[i].opens, found)
		case string(activity.ActionInvoiceNoticeSent):
			if !activitygate.Bypasses(reader) {
				said[i].Detail = nil
			}
		}
		if sealed := opened[i]; sealed != nil {
			said[i].Detail = sealed
		}
		if work[i].kind.Detail == activity.DetailSupportPerson {
			said[i].Detail = supportPerson(work[i], people)
		}
		if declineReasonFor(work[i]) != "" {
			said[i].Detail = declined(reasons[work[i].opens.OfferID])
		}
	}
	return said, nil
}

// voidReason is read from the Superbill, never the diff, so Erasure blanking
// it removes it. opens is nil for a reader the Superbill's own read refuses.
func voidReason(opens *Opens, found present) *Detail {
	if opens == nil || found.voidReasons[opens.SuperbillID] == "" {
		return nil
	}
	return &Detail{Kind: activity.DetailReason, Values: map[string]activitypage.Value{"voidReason": found.voidReasons[opens.SuperbillID]}}
}

// sealedFacts is what each kind of detail lets out of a sealed diff.
var sealedFacts = map[activity.DetailKind]func(action string, diff []byte) map[string]string{
	activity.DetailPayer:   engagement.PayerFacts,
	activity.DetailMailing: func(_ string, diff []byte) map[string]string { return claim.MailingFacts(diff) },
}

// openSealed opens the sealed entries on the page whose detail is one of
// sealedFacts, by their place, and carries only what that lets out. A diff was
// sealed under the key of the record its Engagement was on then, so each record
// merged into that one is tried too. An entry whose keys are gone carries nothing.
func openSealed(ctx context.Context, tx *sql.Tx, entries []Entry, work []pending, facts map[string]engagementFacts) (map[int]*Detail, error) {
	var at []int
	var clientIDs []string
	for i, e := range entries {
		if sealedFacts[work[i].kind.Detail] == nil || erased(e, facts, nil) || !clientkey.IsSealed(e.Diff) {
			continue
		}
		at = append(at, i)
		clientIDs = append(clientIDs, facts[e.SubjectID].clientID)
	}
	details := map[int]*Detail{}
	if len(at) == 0 {
		return details, nil
	}
	absorbed, err := client.AbsorbedRecords(ctx, tx, clientIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("activityopen: %w", err)
	}
	envelopes := make([]clientkey.Envelope, len(at))
	for n, i := range at {
		envelopes[n] = clientkey.Envelope{
			ClientID: clientIDs[n], SealedUnder: append([]string{clientIDs[n]}, absorbed[clientIDs[n]]...),
			Fields: fieldsOf(work[i].kind.Detail, entries[i].Action), Stored: entries[i].Diff,
		}
	}
	opened, err := clientkey.Open(ctx, tx, sealedread.Activity, envelopes)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("activityopen: %w", err)
	}
	for n, i := range at {
		if opened[n].Err != nil {
			continue
		}
		values := map[string]activitypage.Value{}
		for key, value := range sealedFacts[work[i].kind.Detail](entries[i].Action, opened[n].Plaintext) {
			values[key] = value
		}
		if len(values) > 0 {
			details[i] = &Detail{Kind: work[i].kind.Detail, Values: values}
		}
	}
	return details, nil
}

// fieldsOf is what the record of the read says sealedFacts let out.
func fieldsOf(detail activity.DetailKind, action string) []sealedread.Field {
	switch {
	case detail == activity.DetailMailing:
		return []sealedread.Field{sealedread.PaperClaim}
	case action == string(activity.ActionEligibilityChecked):
		return []sealedread.Field{sealedread.PayerName, sealedread.CoverageOutcome}
	}
	return []sealedread.Field{sealedread.PayerName, sealedread.PayerDates}
}

// declineReasonFor is the Offer whose reason p carries: empty unless p is a
// decline whose Offers its reader may open.
func declineReasonFor(p pending) string {
	if p.kind.Detail != activity.DetailDecline || p.opens == nil {
		return ""
	}
	return p.opens.OfferID
}

func readDeclineReasons(ctx context.Context, tx *sql.Tx, work []pending) (map[string]string, error) {
	var offerIDs []string
	for _, p := range work {
		if id := declineReasonFor(p); id != "" {
			offerIDs = append(offerIDs, id)
		}
	}
	reasons := map[string]string{}
	return reasons, readPairs(ctx, tx, declineReasonsQuery, offerIDs, reasons)
}

func declined(reason string) *Detail {
	if reason == "" {
		return nil
	}
	return &Detail{Kind: activity.DetailDecline, Values: map[string]activitypage.Value{"reason": reason}}
}

func readSupportPeople(ctx context.Context, tx *sql.Tx, work []pending) (map[string]string, error) {
	var ids []string
	for _, p := range work {
		if p.kind.Detail == activity.DetailSupportPerson {
			if id := diffString(p.diff, activity.DiffKeySupportPersonID); id != "" {
				ids = append(ids, id)
			}
		}
	}
	people := map[string]string{}
	return people, readPairs(ctx, tx, supportPeopleQuery, ids, people)
}

// supportPerson is p's detail with the person's name read from their row.
func supportPerson(p pending, people map[string]string) *Detail {
	name := people[diffString(p.diff, activity.DiffKeySupportPersonID)]
	if name == "" {
		return nil
	}
	values := map[string]activitypage.Value{"supportPersonName": name}
	for _, key := range p.kind.Values {
		if v, ok := p.diff[key]; ok {
			values[key] = v
		}
	}
	return &Detail{Kind: activity.DetailSupportPerson, Values: values}
}

// readDiff is raw's values. A sealed diff has only the Claim's id beside its
// envelope.
func readDiff(raw []byte) map[string]jsontext.Value {
	if len(raw) == 0 {
		return nil
	}
	var m map[string]jsontext.Value
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil
	}
	if clientkey.IsSealed(raw) {
		return map[string]jsontext.Value{activity.DiffKeyClaimID: m[activity.DiffKeyClaimID]}
	}
	return m
}

func diffString(diff map[string]jsontext.Value, key string) string {
	var s string
	if err := json.Unmarshal(diff[key], &s); err != nil {
		return ""
	}
	return s
}

// engagementFacts is what an Engagement's entries need to know about it.
type engagementFacts struct {
	clientID string
	erased   bool
	birth    engagement.BirthPlanInputs
}

func erased(e Entry, facts map[string]engagementFacts, erasedClients map[string]bool) bool {
	switch e.SubjectKind {
	case activity.SubjectEngagement:
		f, ok := facts[e.SubjectID]
		return !ok || f.erased
	case activity.SubjectClient:
		return erasedClients[e.SubjectID]
	}
	return false
}

// candidate is the thing e would open for reader if it is still there:
// nil when the reader's role or the handler's own predicate refuses it, or
// when the entry does not name the record its page needs.
func candidate(reader staffauth.Reader, e Entry, kind activity.Kind, diff map[string]jsontext.Value, facts map[string]engagementFacts) *Opens {
	if kind.OpensVisit && diffString(diff, activity.DiffKeyVisitID) != "" {
		kind.Opens = activity.TargetVisit
	}
	r, ok := RouteOf(kind.Opens, kind.Section)
	if key := activity.IDKey(kind.Opens); !ok || !staffauth.HoldsAny(reader, r.Roles) || (key != "" && diffString(diff, key) == "") {
		return nil
	}
	o := &Opens{Kind: kind.Opens}
	switch e.SubjectKind {
	case activity.SubjectEngagement:
		o.EngagementID = e.SubjectID
	case activity.SubjectClient:
		o.ClientID = e.SubjectID
	case activity.SubjectConsultationRequest:
		o.RequestID = e.SubjectID
	case activity.SubjectMembership:
		o.StaffID = e.SubjectID
	}
	switch kind.Opens {
	case activity.TargetContract:
		o.ContractID = diffString(diff, activity.DiffKeyContractID)
	case activity.TargetInvoice:
		o.InvoiceID = diffString(diff, activity.DiffKeyInvoiceID)
		if !activitygate.Bypasses(reader) {
			return nil
		}
	case activity.TargetVisit:
		o.VisitID = diffString(diff, activity.DiffKeyVisitID)
	case activity.TargetOffers:
		o.OfferID = diffString(diff, activity.DiffKeyOfferID)
	case activity.TargetSuperbill:
		o.SuperbillID = diffString(diff, activity.DiffKeySuperbillID)
	case activity.TargetClaim:
		o.ClaimID = diffString(diff, activity.DiffKeyClaimID)
		if !claim.MayRead(reader) {
			return nil
		}
	case activity.TargetBirthPlan:
		if !engagement.OffersBirthPlan(facts[e.SubjectID].birth) {
			return nil
		}
	case activity.TargetSettings:
		o.Section = kind.Section
	case activity.TargetNothing, activity.TargetEngagement, activity.TargetDoulaFees, activity.TargetCarePlan,
		activity.TargetClient, activity.TargetConsultationRequest, activity.TargetStaff:
	}
	return o
}

// candidates gathers, per table, the ids a page's entries would open.
type candidates struct {
	contracts, invoices, visits, superbills, claims, plans, requests, staff []string
}

func (c *candidates) note(o *Opens) {
	if o == nil {
		return
	}
	switch o.Kind {
	case activity.TargetContract:
		c.contracts = append(c.contracts, o.EngagementID)
	case activity.TargetInvoice:
		c.invoices = append(c.invoices, o.InvoiceID)
	case activity.TargetVisit:
		c.visits = append(c.visits, o.VisitID)
	case activity.TargetSuperbill:
		c.superbills = append(c.superbills, o.SuperbillID)
	case activity.TargetClaim:
		c.claims = append(c.claims, o.ClaimID)
	case activity.TargetCarePlan, activity.TargetBirthPlan:
		c.plans = append(c.plans, o.EngagementID)
	case activity.TargetConsultationRequest:
		c.requests = append(c.requests, o.RequestID)
	case activity.TargetStaff:
		c.staff = append(c.staff, o.StaffID)
	case activity.TargetNothing, activity.TargetEngagement, activity.TargetOffers, activity.TargetDoulaFees,
		activity.TargetClient, activity.TargetSettings:
	}
}

// present is what is still there: by id, and for a Contract or a Plan by
// Engagement.
type present struct {
	ids             map[string]bool
	currentContract map[string]string
	plans           map[string]bool
	voidReasons     map[string]string
}

func (p present) has(o *Opens) bool {
	switch o.Kind {
	case activity.TargetContract:
		return p.currentContract[o.EngagementID] == o.ContractID
	case activity.TargetInvoice:
		return p.ids[o.InvoiceID]
	case activity.TargetVisit:
		return p.ids[o.VisitID]
	case activity.TargetSuperbill:
		_, ok := p.voidReasons[o.SuperbillID]
		return ok
	case activity.TargetClaim:
		return p.ids[o.ClaimID]
	case activity.TargetCarePlan, activity.TargetBirthPlan:
		return p.plans[o.EngagementID+"|"+string(o.Kind)]
	case activity.TargetConsultationRequest:
		return p.ids[o.RequestID]
	case activity.TargetStaff:
		return p.ids[o.StaffID]
	case activity.TargetNothing, activity.TargetEngagement, activity.TargetOffers, activity.TargetDoulaFees,
		activity.TargetClient, activity.TargetSettings:
	}
	return true
}

// The reads below run on the reader's own transaction, so a row her RLS
// does not reach is not there for her.
const (
	engagementsQuery = `SELECT e.id::text, e.client_id::text, c.standing = 'erased', e.kind::text, e.birth_outcome::text, e.babies_born_alive
	  FROM engagements e JOIN clients c ON c.id = e.client_id WHERE e.id = ANY($1::uuid[])`
	erasedClientsQuery = `SELECT id::text FROM clients WHERE id = ANY($1::uuid[]) AND standing = 'erased'`
	// currentContractsQuery is the Contract an Engagement's contract read
	// answers with: its newest.
	currentContractsQuery = `SELECT DISTINCT ON (engagement_id) engagement_id::text, id::text FROM contracts
	  WHERE engagement_id = ANY($1::uuid[]) ORDER BY engagement_id, created_at DESC, id DESC`
	plansQuery          = `SELECT engagement_id::text || '|' || plan_type::text FROM plan_instances WHERE engagement_id = ANY($1::uuid[])`
	invoicesQuery       = `SELECT id::text FROM invoices WHERE id = ANY($1::uuid[])`
	visitsQuery         = `SELECT id::text FROM visits WHERE id = ANY($1::uuid[])`
	superbillQuery      = `SELECT id::text, COALESCE(void_reason, '') FROM superbills WHERE id = ANY($1::uuid[])`
	claimsQuery         = `SELECT DISTINCT c.id::text FROM claims c JOIN claim_versions v ON v.claim_id = c.id WHERE c.id = ANY($1::uuid[])`
	requestsQuery       = `SELECT id::text FROM consultation_requests WHERE id = ANY($1::uuid[])`
	staffQuery          = `SELECT staff_id::text FROM practice_memberships WHERE staff_id = ANY($1::uuid[])`
	namesQuery          = `SELECT id::text, name FROM staff WHERE id = ANY($1::uuid[])`
	supportPeopleQuery  = `SELECT id::text, name FROM support_people WHERE id = ANY($1::uuid[])`
	declineReasonsQuery = `SELECT id::text, decline_reason FROM engagement_offers WHERE id = ANY($1::uuid[]) AND decline_reason IS NOT NULL`
)

func (c candidates) find(ctx context.Context, tx *sql.Tx) (present, error) {
	p := present{ids: map[string]bool{}, currentContract: map[string]string{}, plans: map[string]bool{}, voidReasons: map[string]string{}}
	for _, q := range []struct {
		query string
		ids   []string
	}{
		{invoicesQuery, c.invoices}, {visitsQuery, c.visits},
		{claimsQuery, c.claims}, {requestsQuery, c.requests}, {staffQuery, c.staff},
	} {
		if err := readIDs(ctx, tx, q.query, q.ids, p.ids); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return present{}, err
		}
	}
	if err := readIDs(ctx, tx, plansQuery, c.plans, p.plans); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return present{}, err
	}
	if err := readPairs(ctx, tx, superbillQuery, c.superbills, p.voidReasons); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return present{}, err
	}
	if err := readPairs(ctx, tx, currentContractsQuery, c.contracts, p.currentContract); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return present{}, err
	}
	return p, nil
}

func readIDs(ctx context.Context, tx *sql.Tx, query string, ids []string, into map[string]bool) error {
	return readRows(ctx, tx, query, ids, func(rows *sql.Rows) error {
		var id string
		if err := rows.Scan(&id); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("activityopen: scan: %w", err)
		}
		into[id] = true
		return nil
	})
}

func readPairs(ctx context.Context, tx *sql.Tx, query string, ids []string, into map[string]string) error {
	return readRows(ctx, tx, query, ids, func(rows *sql.Rows) error {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("activityopen: scan: %w", err)
		}
		into[key] = value
		return nil
	})
}

// readRows runs query over ids, when there are any, and hands each row to
// scan.
func readRows(ctx context.Context, tx *sql.Tx, query string, ids []string, scan func(*sql.Rows) error) error {
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.QueryContext(ctx, query, ids)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("activityopen: read: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		if err := scan(rows); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return err
		}
	}
	return wrapRows(rows.Err())
}

func wrapRows(err error) error {
	if err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("activityopen: iterate: %w", err)
	}
	return nil
}

func readEngagements(ctx context.Context, tx *sql.Tx, ids []string) (map[string]engagementFacts, error) {
	facts := map[string]engagementFacts{}
	if len(ids) == 0 {
		return facts, nil
	}
	rows, err := tx.QueryContext(ctx, engagementsQuery, ids)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("activityopen: read engagements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, kind string
		var f engagementFacts
		var outcome sql.NullString
		if err := rows.Scan(&id, &f.clientID, &f.erased, &kind, &outcome, &f.birth.BabiesBornAlive); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("activityopen: scan engagement: %w", err)
		}
		f.birth.Kind = engagement.Kind(kind)
		if outcome.Valid {
			f.birth.BirthOutcome = &outcome.String
		}
		facts[id] = f
	}
	return facts, wrapRows(rows.Err())
}

func readErasedClients(ctx context.Context, tx *sql.Tx, ids []string) (map[string]bool, error) {
	erased := map[string]bool{}
	return erased, readIDs(ctx, tx, erasedClientsQuery, ids, erased)
}

func doulaIDs(entries []Entry, work []pending, facts map[string]engagementFacts, erasedClients map[string]bool) []string {
	var ids []string
	for i, e := range entries {
		if erased(e, facts, erasedClients) {
			continue
		}
		for _, key := range work[i].kind.Doulas {
			if id := diffString(work[i].diff, key); id != "" {
				ids = append(ids, id)
			}
		}
		if work[i].kind.Detail == activity.DetailGap {
			for _, key := range work[i].kind.Values {
				ids = append(ids, gapDoulaIDs(work[i].diff[key])...)
			}
		}
	}
	return ids
}

// gapDoulaKeys are the staff ids on each side of a coverage gap's diff: who is
// away, and who covers.
var gapDoulaKeys = []string{"staffId", "coveringStaffId"}

func gapSide(raw jsontext.Value) map[string]jsontext.Value {
	var side map[string]jsontext.Value
	if len(raw) == 0 || json.Unmarshal(raw, &side) != nil {
		return nil
	}
	return side
}

func gapDoulaIDs(raw jsontext.Value) []string {
	side := gapSide(raw)
	var ids []string
	for _, key := range gapDoulaKeys {
		if id := diffString(side, key); id != "" {
			ids = append(ids, id)
		}
	}
	return ids
}

// namedGapSide is one side of a coverage gap's diff with each Doula's name
// beside her id.
func namedGapSide(raw jsontext.Value, names map[string]string) map[string]activitypage.Value {
	side := gapSide(raw)
	named := map[string]activitypage.Value{}
	for key, value := range side {
		named[key] = value
	}
	for _, key := range gapDoulaKeys {
		if id := diffString(side, key); id != "" {
			named[nameKey(key)] = nameOr(names, id)
		}
	}
	return named
}

func nameOr(names map[string]string, id string) string {
	if name, ok := names[id]; ok {
		return name
	}
	return activity.DepartedStaffName
}

func readNames(ctx context.Context, tx *sql.Tx, ids []string) (map[string]string, error) {
	names := map[string]string{}
	return names, readPairs(ctx, tx, namesQuery, ids, names)
}

// nameKey is the value key a Doula's name is carried under, beside the
// key her id is.
func nameKey(idKey string) string {
	return strings.Replace(idKey, "Id", "Name", 1)
}

func detail(kind activity.Kind, diff map[string]jsontext.Value, names map[string]string) *Detail {
	if kind.Detail == activity.DetailNone || diff == nil {
		return nil
	}
	values := map[string]activitypage.Value{}
	if kind.Detail == activity.DetailExport {
		for k, v := range diff {
			values[k] = v
		}
	}
	for _, key := range kind.Values {
		if v, ok := diff[key]; ok && string(v) != "null" {
			values[key] = v
			if kind.Detail == activity.DetailGap {
				values[key] = namedGapSide(v, names)
			}
		}
	}
	for _, key := range kind.Doulas {
		id := diffString(diff, key)
		if id == "" {
			continue
		}
		values[key] = diff[key]
		values[nameKey(key)] = nameOr(names, id)
	}
	if len(values) == 0 {
		return nil
	}
	return &Detail{Kind: kind.Detail, Values: values}
}
