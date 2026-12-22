package engagement

import (
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
)

// The three kinds the record's Activity filter names (#2755), as the
// ?kind= parameter spells them. No kind is every entry.
const (
	paramKind  = "kind"
	kindCare   = string(activity.GroupCare)
	kindMoney  = string(activity.GroupMoney)
	kindDoulas = string(activity.GroupDoulas)
)

const (
	// MsgActivityKindUnknown is the kind parameter on the Activity read. The
	// screen offers the three kinds as named links; this is for a caller that
	// typed its own.
	MsgActivityKindUnknown = "Choose care, money or doulas"
	// MsgActivityKindNotShown is the sentence over it.
	MsgActivityKindNotShown = "Those entries could not be shown."
)

// activityKinds is the actions of each kind an Engagement's ledger holds,
// read from activity's catalog (#3623), where each action's group is
// decided once for every reader of the ledger and the Practice feed.
var activityKinds = map[string][]string{
	kindCare:   engagementActions(activity.GroupCare),
	kindMoney:  engagementActions(activity.GroupMoney),
	kindDoulas: engagementActions(activity.GroupDoulas),
}

func engagementActions(group activity.Group) []string {
	return activity.ActionsWhere(func(k activity.Kind) bool {
		return k.Subject == activity.SubjectEngagement && k.Group == group
	})
}

// groupOf is action's group, empty for an action the catalog does not
// decide.
func groupOf(action string) activity.Group {
	k, _ := activity.KindOf(activity.SubjectEngagement, action)
	return k.Group
}

// activityKindActions is the action names of ?kind=kind: nil for no kind,
// ok false for one that is not a kind.
func activityKindActions(kind string) (actions []string, ok bool) {
	if kind == "" {
		return nil, true
	}
	actions, ok = activityKinds[kind]
	return actions, ok
}

// parseActivityKind reads ?kind=, writing the 400 itself for one that is
// not a kind.
func parseActivityKind(w http.ResponseWriter, r *http.Request) (actions []string, ok bool) {
	actions, ok = activityKindActions(r.URL.Query().Get(paramKind))
	if !ok {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgActivityKindNotShown,
			map[string]string{paramKind: MsgActivityKindUnknown})
	}
	return actions, ok
}
