package testdb

import "doula-cloud/api/internal/activity"

// SealedClaimActions is every Claim action the product writes sealed.
var SealedClaimActions = []activity.EngagementAction{
	activity.ActionClaimSubmitted, activity.ActionClaimCorrected, activity.ActionClaimVoided, activity.ActionClaimRefiled,
	activity.ActionClaimStatusChecked, activity.ActionClaimLineChanged, activity.ActionClaimCorrectionDiscarded,
	activity.ActionClaimNotSent, activity.ActionClaimSendFailed, activity.ActionClaimSendArrived, activity.ActionClaimFileReceived,
	activity.ActionRemittanceOverride, activity.ActionDelayReasonGiven, activity.ActionClaimPayerChanged,
	activity.ActionClaimPayerAnswerRecorded, activity.ActionClaimMailed, activity.ActionReviewCauseStated, activity.ActionClaimPaperAnswerRecorded, activity.ActionClaimReviewAsked, activity.ActionClaimReviewAnswered,
	activity.ActionClaimExceptionStated, activity.ActionClaimMailingCorrected,
}
