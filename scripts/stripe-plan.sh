#!/usr/bin/env bash
# Plans one Stripe root, terraform/stripe-sandbox or terraform/stripe-live,
# with its read-only restricted key, for terraform-plan.yml (#2390, #2463).
# Never applies.
#
#   nothing differs                             green
#   the secret has no version yet               green, skipped
#   a pull request that changes this root       green, the plan reported (#2503)
#   a pull request behind trunk on this root    red, rebase
#   the account matches an earlier commit of    green, and an issue says that
#     this root on trunk                          the merge waits for its apply
#   anything else is drift                      red
#
# The last-but-one row is what `applied_sha` is to the Google Cloud root
# (#2680). A Stripe apply needs a key that only the founder types, so it can
# come hours after the merge, and no other pull request should fail meanwhile.
#
# Usage: scripts/stripe-plan.sh <stripe-sandbox|stripe-live>
# Environment: EVENT_NAME, PR_HEAD_SHA, REPO, GH_TOKEN, GITHUB_STEP_SUMMARY.
# terraform's own output is never printed unless it failed to run: attribute
# names only, never values (#1052).
set -euo pipefail

root="${1:-}"
case "$root" in
  stripe-sandbox)
    account="the Sandbox"
    secret="doula-cloud-stripe-sandbox-plan-key"
    prefix="rk_test_"
    ;;
  stripe-live)
    account="the live account"
    secret="doula-cloud-stripe-live-plan-key"
    prefix="rk_live_"
    ;;
  *)
    echo "usage: scripts/stripe-plan.sh <stripe-sandbox|stripe-live>" >&2
    exit 2
    ;;
esac

repo_root=$(git rev-parse --show-toplevel)
cd "$repo_root"
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
event="${EVENT_NAME:-}"
paths=("terraform/$root" terraform/stripe)
work=$(mktemp -d)
trap 'git worktree remove --force "$work/earlier" 2>/dev/null || true; rm -rf "$work"' EXIT

list_exit=0
found=$(gcloud secrets versions list "$secret" --project doula-cloud --filter='state:ENABLED' --limit=1 --format='value(name)' 2>"$work/list.err") || list_exit=$?
if [ "$list_exit" -ne 0 ] && ! grep -q NOT_FOUND "$work/list.err"; then
  cat "$work/list.err"
  exit 1
fi
if [ "$list_exit" -ne 0 ] || [ -z "$found" ]; then
  echo "Skipped: Secret Manager \`$secret\` has no enabled version yet, so there is no key to plan $account with." | tee -a "$summary"
  exit 0
fi

key=$(gcloud secrets versions access latest --secret="$secret" --project doula-cloud)
echo "::add-mask::$key"
if [[ "$key" != "$prefix"* ]]; then
  echo "$secret does not hold a restricted key for $account ($prefix...)."
  exit 1
fi

# plan <checkout> <log>: 0 nothing differs, 2 something does, 1 it did not run.
plan() {
  local status=0
  bash "$repo_root/scripts/retry.sh" terraform -chdir="$1/terraform/$root" init -reconfigure -input=false -no-color >/dev/null || return 1
  TF_VAR_stripe_api_key="$key" terraform -chdir="$1/terraform/$root" plan -detailed-exitcode -input=false -no-color -lock-timeout=480s -out="$work/tfplan" >"$2" 2>&1 || status=$?
  return "$status"
}

title="Stripe Terraform is waiting for its apply ($root)"
waiting_issue() {
  gh issue list -R "$REPO" --state open --search "\"$title\" in:title" --json number,title --jq "map(select(.title == \"$title\")) | .[0].number // empty"
}

plan_exit=0
plan "$repo_root" "$work/plan.log" || plan_exit=$?
if [ "$plan_exit" -eq 1 ]; then
  echo "terraform plan failed to run (not a drift finding):"
  cat "$work/plan.log" 2>/dev/null || true
  exit 1
fi
if [ "$plan_exit" -eq 0 ]; then
  echo "No changes. $account matches terraform/$root." | tee -a "$summary"
  if [ "$event" != "pull_request" ]; then
    existing=$(waiting_issue)
    [ -z "$existing" ] || gh issue close "$existing" -R "$REPO" --comment "Applied: $account matches trunk's \`terraform/$root\` again."
  fi
  exit 0
fi

terraform -chdir="terraform/$root" show -json "$work/tfplan" >"$work/plan.json"
table=$(jq -r --arg account "$account" '
  def changed_keys(b; a):
    (b // {}) as $b | (a // {}) as $a |
    (($b | keys) + ($a | keys) | unique) as $allkeys |
    ($allkeys | map(select($b[.] != $a[.])));

  [.resource_changes[] | select(.mode == "managed" and (.change.actions != ["no-op"] or .change.importing != null))] as $drifted
  | ($drifted | length | tostring) + " Stripe resource(s) differ from " + $account + ". Attribute NAMES only, never values.\n\n" +
    "| Resource | Action | Changed attributes |\n|---|---|---|\n" +
    ( [ $drifted[]
        | "| `" + .address + "` | " + ((if .change.importing != null then ["import"] else [] end) + (.change.actions | map(select(. != "no-op"))) | join(",")) + " | " + (changed_keys(.change.before; .change.after) | join(", ")) + " |"
      ] | join("\n") )
' "$work/plan.json")
echo "$table"

git fetch --quiet origin trunk || true

if [ "$event" = "pull_request" ]; then
  merge_base=$(git merge-base HEAD origin/trunk 2>/dev/null || true)
  if [ -n "$merge_base" ] && [ -n "$(git diff --name-only "$merge_base" origin/trunk -- "${paths[@]}")" ]; then
    printf '%s\n\n%s\n' "This branch is behind \`trunk\` on a Stripe Terraform change. Rebase onto \`trunk\` and push; if the plan is still non-empty after that, it is drift." "$table" >>"$summary"
    echo "This branch is behind trunk on a Stripe Terraform change -- rebase onto trunk and push. See the job summary."
    exit 1
  fi
  head_base=$(git merge-base "$PR_HEAD_SHA" origin/trunk 2>/dev/null || true)
  if [ -n "$head_base" ] && [ -n "$(git diff --name-only "$head_base" "$PR_HEAD_SHA" -- "${paths[@]}")" ]; then
    printf '%s\n\n%s\n' "This pull request changes \`terraform/$root\` or \`terraform/stripe\`, so this plan is information, not a gate (#2503). Merge, then apply from trunk (docs/infrastructure.md, \"Stripe state\")." "$table" >>"$summary"
    echo "The plan of $account is non-empty, and this pull request changes its configuration -- reported, not failed. Apply from trunk after the merge."
    exit 0
  fi
fi

# The newest commit is the configuration just planned, so start one before it.
# An earlier one that does not plan answers nothing, and is passed over.
earlier=""
for sha in $(git log --skip=1 -5 --format=%H origin/trunk -- "${paths[@]}"); do
  git worktree remove --force "$work/earlier" 2>/dev/null || true
  git worktree add --quiet --detach "$work/earlier" "$sha"
  [ -d "$work/earlier/terraform/$root" ] || break
  if plan "$work/earlier" "$work/earlier.log"; then
    earlier="$sha"
    break
  fi
done

if [ -z "$earlier" ]; then
  echo "$table" >>"$summary"
  echo "The plan of $account is non-empty, and it matches no recent commit of its configuration -- see the table above for what differs."
  exit 1
fi

{
  echo "$account has the \`terraform/$root\` of \`$earlier\`, and trunk has moved on. This is not drift and nothing is red: it waits for an \`apply\`, which needs a Stripe key only the founder types."
  echo
  git log --oneline "$earlier"..origin/trunk -- "${paths[@]}" | sed 's/^/- /'
  echo
  echo "$table"
  echo
  echo "The command is in docs/infrastructure.md, \"Stripe state\". This issue is opened and closed by \`scripts/stripe-plan.sh\`."
} >"$work/waiting.md"
cat "$work/waiting.md" >>"$summary"
echo "::notice::$account waits for an apply of a merged change under terraform/$root or terraform/stripe -- reported, not failed."
if [ "$event" != "pull_request" ]; then
  existing=$(waiting_issue)
  if [ -n "$existing" ]; then
    gh issue edit "$existing" -R "$REPO" --body-file "$work/waiting.md"
  else
    gh issue create -R "$REPO" --title "$title" --assignee markgoho --body-file "$work/waiting.md"
  fi
fi
