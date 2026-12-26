package activityopen

import (
	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/staffauth"
)

// Route is the read a Target's page makes, and the roles it is mounted
// with. An entry opens the target only for a reader HoldsAny allows on
// it; TestTargetRoutes_MatchTheMounts (package main) holds each to the
// route actually mounted.
type Route struct {
	Pattern string
	Roles   []string
}

const (
	base           = "/api/practices/{practiceId}"
	engagementBase = base + "/engagements/{engagementId}"
)

var targetRoutes = map[activity.Target]Route{
	activity.TargetEngagement:          {engagementBase, staffauth.AnyStaff},
	activity.TargetContract:            {engagementBase + "/contract", staffauth.AnyStaff},
	activity.TargetInvoice:             {engagementBase + "/contract/invoices", staffauth.AnyStaff},
	activity.TargetVisit:               {engagementBase + "/visits", staffauth.AnyStaff},
	activity.TargetOffers:              {engagementBase + "/offers", staffauth.OwnerAndAdmin},
	activity.TargetDoulaFees:           {engagementBase + "/doula-fees", staffauth.OwnerAndAdmin},
	activity.TargetSuperbill:           {engagementBase + "/superbills/{superbillId}", staffauth.OwnerAndAdmin},
	activity.TargetClaim:               {engagementBase + "/claims/{claimId}", staffauth.AnyStaff},
	activity.TargetCarePlan:            {engagementBase + "/plans/{planType}", staffauth.AnyStaff},
	activity.TargetBirthPlan:           {engagementBase + "/plans/{planType}", staffauth.AnyStaff},
	activity.TargetClient:              {base + "/clients/{clientId}", staffauth.AnyStaff},
	activity.TargetConsultationRequest: {base + "/consultation-requests/{requestId}", staffauth.OwnerAndAdmin},
	activity.TargetStaff:               {base + "/staff/{staffId}/membership-history", staffauth.OwnerAndAdmin},
}

var sectionRoutes = map[string]Route{
	activity.SectionRates:          {base + "/rates", staffauth.AnyStaff},
	activity.SectionName:           {base + "/session", staffauth.AnyStaff},
	activity.SectionWebsite:        {base + "/website", staffauth.AnyStaff},
	activity.SectionTimezone:       {base + "/timezone", staffauth.AnyStaff},
	activity.SectionOnCall:         {base + "/on-call-settings", staffauth.OwnerAndAdmin},
	activity.SectionUrgentCalls:    {base + "/urgent-calls", staffauth.OwnerAndAdmin},
	activity.SectionCareLength:     {base + "/care-length", staffauth.OwnerAndAdmin},
	activity.SectionBillingDetails: {base + "/billing-details", staffauth.OwnerAndAdmin},
	activity.SectionClaimCharges:   {base + "/claim-charges", staffauth.OwnerAndAdmin},
	activity.SectionPayments:       {base + "/payments/connect", staffauth.OwnerAndAdmin},
	activity.SectionBillingSetup:   {base + "/billing-setup/payer-enrollments", staffauth.OwnerAndAdmin},
	activity.SectionRequestLink:    {base + "/request-link", staffauth.OwnerAndAdmin},
	activity.SectionAssistants:     {base + "/assistants", staffauth.OwnerAndAdmin},
	activity.SectionDeletion:       {base + "/deletion", staffauth.OwnerOnly},
	activity.SectionMFA:            {base + "/mfa-required/impact", staffauth.OwnerOnly},
	activity.SectionAgreement:      {base + "/billing-setup/agreement", staffauth.OwnerAndAdmin},
	activity.SectionContractTerms:  {base + "/contract-template", staffauth.AnyStaff},

	activity.SectionCarePlanQuestions:  {base + "/plan-templates/{planType}", staffauth.AnyStaff},
	activity.SectionBirthPlanQuestions: {base + "/plan-templates/{planType}", staffauth.AnyStaff},
	activity.SectionPracticeQuestions:  {base + "/client-field-template", staffauth.AnyStaff},
}

// Routes is every read an entry can open, for the test that holds them to
// the mounts.
func Routes() []Route {
	out := make([]Route, 0, len(targetRoutes)+len(sectionRoutes))
	for _, r := range targetRoutes {
		out = append(out, r)
	}
	for _, r := range sectionRoutes {
		out = append(out, r)
	}
	return out
}

// RouteOf is the read target opens, and false for TargetNothing or a
// section no route names.
func RouteOf(target activity.Target, section string) (Route, bool) {
	if target == activity.TargetSettings {
		r, ok := sectionRoutes[section]
		return r, ok
	}
	r, ok := targetRoutes[target]
	return r, ok
}
