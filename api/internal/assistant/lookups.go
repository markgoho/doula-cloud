package assistant

import (
	"fmt"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/cardpayments"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/practicetimezone"
)

type setupStep struct {
	Step string `json:"step"`
	Done bool   `json:"done"`
	Page string `json:"page"`
}

type setupAnswer struct {
	PracticeName string      `json:"practiceName"`
	Steps        []setupStep `json:"steps"`
}

func (a asker) setup() (any, error) {
	var name string
	var hasZone, hasRates, hasWebsite, hasUrgentNumber, canTakeCards, hasCarePlan, hasBirthPlan bool
	const hasQuestions = `EXISTS (SELECT 1 FROM plan_templates t WHERE t.practice_id = p.id AND t.plan_type = '%s' AND jsonb_array_length(t.fields) > 0)`
	err := a.Tx.QueryRowContext(a.ctx,
		`SELECT p.name, p.timezone <> '', p.urgent_call_phone IS NOT NULL, `+cardpayments.ClientsCanPayExpr+`,
		        EXISTS (SELECT 1 FROM practice_rates r WHERE r.practice_id = p.id)
		          OR EXISTS (SELECT 1 FROM practice_postpartum_hours h WHERE h.practice_id = p.id AND h.hourly_cents IS NOT NULL),
		        EXISTS (SELECT 1 FROM practice_websites w WHERE w.practice_id = p.id),
		        `+fmt.Sprintf(hasQuestions, "care_plan")+`, `+fmt.Sprintf(hasQuestions, "birth_plan")+`
		   FROM practices p WHERE p.id = $1`, a.PracticeID,
	).Scan(&name, &hasZone, &hasUrgentNumber, &canTakeCards, &hasRates, &hasWebsite, &hasCarePlan, &hasBirthPlan)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("assistant: read setup: %w", err)
	}
	terms, err := contracts.Terms(a.ctx, a.Tx, a.PracticeID)
	return setupAnswer{PracticeName: name, Steps: []setupStep{
		{"Time zone", hasZone, a.pageNamed("time_zone")},
		{"Rates", hasRates, a.pageNamed("rates")},
		{"Contract terms in the Practice's own words", terms.Prose != "" && !terms.IsStarting, a.pageNamed("contract_terms")},
		{"Care Plan questions", hasCarePlan, a.pageNamed("plan_questions")},
		{"Birth Plan questions", hasBirthPlan, a.pageNamed("plan_questions")},
		{"Website", hasWebsite, a.pageNamed("website")},
		{"Card and bank payments through Stripe", canTakeCards, a.pageNamed("getting_paid")},
		{"Number for urgent calls", hasUrgentNumber, a.pageNamed("urgent_calls")},
	}}, err //nolint:wrapcheck // contracts names its own failures
}

// invoiceTotal is a count of Invoices and what they come to. The amount is
// left out, and Withheld set, when it is one Client's own.
type invoiceTotal struct {
	Count       int    `json:"count"`
	AmountCents *int64 `json:"amountCents,omitzero"`
	Withheld    bool   `json:"amountWithheld,omitzero"`
}

type totalsAnswer struct {
	UnpaidInvoices               invoiceTotal `json:"unpaidInvoices"`
	OverdueInvoices              invoiceTotal `json:"overdueInvoices"`
	ContractsWaitingForSignature int          `json:"contractsWaitingForSignature"`
	ConversationsWaitingForReply int          `json:"conversationsWaitingForReply"`
	VisitsThisWeek               int          `json:"visitsThisWeek"`
	CreditsHeld                  int          `json:"creditsHeld"`
}

// owed is the Invoices of one kind, and how many Clients they are between.
type owed struct {
	count   int
	cents   int64
	clients int
}

// isOneClients reports whether the amount belongs to one Client.
func (o owed) isOneClients() bool { return o.clients == 1 }

func (o owed) told(withheld bool) invoiceTotal {
	if withheld {
		return invoiceTotal{Count: o.count, Withheld: true}
	}
	return invoiceTotal{Count: o.count, AmountCents: &o.cents}
}

func (a asker) totals() (any, error) {
	zone, err := practicetimezone.Load(a.ctx, a.Tx, a.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err //nolint:wrapcheck // practicetimezone names its own failures
	}
	now := clock.Now(a.ctx)
	today := practicetimezone.DayOf(now, zone)
	sunday := today.AddDays(-int(today.Time().Weekday()))

	var answer totalsAnswer
	var unpaid, late, notYetDue owed
	err = a.Tx.QueryRowContext(a.ctx,
		`WITH unpaid AS (
		    SELECT i.amount_cents, e.client_id, `+overdue.Expr("$2")+` AS is_overdue
		      FROM invoices i JOIN contracts k ON k.id = i.contract_id JOIN engagements e ON e.id = k.engagement_id
		     WHERE i.practice_id = $1 AND i.status = 'open'
		 )
		 SELECT
		    (SELECT count(*) FROM unpaid), (SELECT COALESCE(sum(amount_cents), 0) FROM unpaid), (SELECT count(DISTINCT client_id) FROM unpaid),
		    (SELECT count(*) FROM unpaid WHERE is_overdue), (SELECT COALESCE(sum(amount_cents), 0) FROM unpaid WHERE is_overdue),
		    (SELECT count(DISTINCT client_id) FROM unpaid WHERE is_overdue),
		    (SELECT count(DISTINCT client_id) FROM unpaid WHERE NOT is_overdue),
		    (SELECT count(*) FROM contracts k JOIN engagements e ON e.id = k.engagement_id WHERE e.practice_id = $1 AND k.status = 'sent'),
		    (SELECT count(*) FROM engagements e JOIN LATERAL (
		         SELECT sender_type FROM messages WHERE messages.engagement_id = e.id ORDER BY created_at DESC, id DESC LIMIT 1
		     ) m ON true WHERE e.practice_id = $1 AND m.sender_type = 'client'),
		    (SELECT count(*) FROM visits v JOIN engagements e ON e.id = v.engagement_id
		      WHERE e.practice_id = $1 AND v.scheduled_at >= $3 AND v.scheduled_at < $4)`,
		a.PracticeID, overdue.From(now, zone), sunday.Start(zone), sunday.AddDays(7).Start(zone),
	).Scan(&unpaid.count, &unpaid.cents, &unpaid.clients, &late.count, &late.cents, &late.clients, &notYetDue.clients,
		&answer.ContractsWaitingForSignature, &answer.ConversationsWaitingForReply, &answer.VisitsThisWeek)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("assistant: read totals: %w", err)
	}

	answer.UnpaidInvoices = unpaid.told(unpaid.isOneClients())
	// Taking the overdue amount from the unpaid one gives what is not yet
	// due, so that has to be more than one Client's too.
	answer.OverdueInvoices = late.told(late.isOneClients() || (!answer.UnpaidInvoices.Withheld && notYetDue.isOneClients()))

	answer.CreditsHeld, err = billing.Balance(a.ctx, a.Tx, a.PracticeID)
	return answer, err //nolint:wrapcheck // billing names its own failures
}

// pages is every page an assistant can give the address of. None is about one
// Client, and a test holds each to a route the app has.
var pages = map[string]string{
	"overview":           "",
	"clients":            "/clients",
	"add_client":         "/clients/new/name",
	"schedule":           "/schedule",
	"contracts":          "/contracts",
	"invoices":           "/invoices",
	"staff":              "/staff",
	"invite_staff":       "/invite",
	"activity":           "/activity",
	"settings":           "/settings",
	"time_zone":          "/settings/timezone",
	"rates":              "/settings/rates",
	"contract_terms":     "/settings/contract-template",
	"plan_questions":     "/settings/plan-templates",
	"practice_questions": "/settings/client-fields",
	"website":            "/settings/website",
	"request_link":       "/settings/request-link",
	"getting_paid":       "/settings/payments",
	"urgent_calls":       "/settings/urgent-calls",
	"on_call":            "/settings/on-call",
	"credits":            "/settings/credits",
	"assistants":         "/settings/assistants",
}

type linkInput struct {
	Page string `json:"page" jsonschema:"one of: overview, clients, add_client, schedule, contracts, invoices, staff, invite_staff, activity, settings, time_zone, rates, contract_terms, plan_questions, practice_questions, website, request_link, getting_paid, urgent_calls, on_call, credits, assistants"`
}

type link struct {
	URL string `json:"url"`
}

func (a asker) page(path string) string {
	return a.origin + "/practices/" + a.PracticeID + path
}

func (a asker) pageNamed(name string) string { return a.page(pages[name]) }

func (a asker) link(in linkInput) (any, error) {
	if _, ok := pages[in.Page]; !ok {
		return nil, refusedError("There is no page with this name.")
	}
	return link{URL: a.pageNamed(in.Page)}, nil
}
