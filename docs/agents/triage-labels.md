# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the mechanism this repo actually uses to record them.

As of [#621](https://github.com/markgoho/doula-cloud/issues/621), the mechanism is the **Status** field on the [DoulaCloud Project](https://github.com/users/markgoho/projects/5), not a label. See `docs/agents/issue-tracker.md` for how to read and write it.

| Role in mattpocock/skills | Status value on the Project | Meaning                                  |
| --------------------------- | ------------------------------ | ----------------------------------------- |
| `needs-triage`              | `Needs triage`                 | Maintainer needs to evaluate this issue  |
| `needs-info`                | `Needs info`                   | Waiting on reporter for more information |
| `ready-for-agent`           | `Ready for agent`              | Fully specified, ready for an AFK agent  |
| `ready-for-human`           | `Ready for human`              | Requires human implementation            |
| `wontfix`                   | *(no Status value)*            | Close the issue as "Not planned"; the `wontfix` label stays on the closed issue as the reason, it just doesn't route through Status |

Status also carries two values with no skill role. `Done` is set automatically by a Project workflow when the issue closes. `In progress` has no workflow behind it — set it by hand (`gh project item-edit`, with the ids under "The ids" below) at the same time you assign yourself the issue; assigning alone does not move Status.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), set the corresponding Status value from this table — do not add a label.

## A container has no triage state

A **container** is an open issue with sub-issues, or one labeled `wayfinder:map` or `capability`, which can wait for its first. It groups other tickets: there is nothing in it to categorize, brief or build. Three rules follow ([#1337](https://github.com/markgoho/doula-cloud/issues/1337)):

- **Its Status means nothing.** The Project adds every new issue as `Needs triage`, and a container keeps whatever value it has. Do not read it and do not set it. It is exempt from Target date too (`docs/agents/issue-tracker.md`).
- **A triage pass never sees one.** Start the pass from the query below, not from the board's `Needs triage` column.
- **It closes when its last sub-issue closes** (`docs/agents/issue-tracker.md`, "A parent stays open until every sub-issue is closed"). A map or a `capability` parent with no sub-issue yet stays open.

The open issues a triage pass can act on, for no GraphQL points:

```sh
gh api --paginate "/repos/markgoho/doula-cloud/issues?state=open&per_page=100" \
  --jq '.[] | select(.pull_request == null) | select(.sub_issues_summary.total == 0) | select([.labels[].name] | any(. == "wayfinder:map" or . == "capability") | not) | .number'
```

Read the Status of those numbers from the one board read of the session.

## The ids

Verified 2026-10-02. These change only if the Project, its Status field, or an option is deleted and recreated; if a write fails with an unknown id, re-read them with the one-point query below.

| What | Id |
| --- | --- |
| Project (number `5`, owner `markgoho`) | `PVT_kwHOAJTs0s4BiPeZ` |
| Status field | `PVTSSF_lAHOAJTs0s4BiPeZzhhIPDg` |
| `Needs triage` | `5377eb7b` |
| `Needs info` | `cd14398b` |
| `Ready for agent` | `64dc43c6` |
| `Ready for human` | `10e1eaa3` |
| `In progress` | `eaaccf1b` |
| `Done` | `57a2c146` |
| Target date field (a date: write it with `--date YYYY-MM-DD`) | `PVTF_lAHOAJTs0s4BiPeZzhhIPGU` |

Re-read the options for 1 GraphQL point (not `gh project field-list`, which costs 101):

```sh
gh api graphql -f query='{ node(id:"PVTSSF_lAHOAJTs0s4BiPeZzhhIPDg") { ... on ProjectV2SingleSelectField { options { id name } } } }'
```

**The item id is per issue. Look it up for that one issue; do not list the board for it.** This returns the item id and the current Status for 1 point, where listing the board costs about one point for each item on it:

```sh
gh api graphql -f query='{ repository(owner:"markgoho", name:"doula-cloud") { issue(number: 1680) { projectItems(first: 5) { nodes { id project { number } fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }'
```

Take the `id` of the node whose `project.number` is `5`. Then the write costs nothing:

```sh
gh project item-edit --id <item id> --project-id PVT_kwHOAJTs0s4BiPeZ --field-id PVTSSF_lAHOAJTs0s4BiPeZzhhIPDg --single-select-option-id eaaccf1b
```

An issue that is on no Project returns an empty `nodes` list. Add it first with `gh project item-add 5 --owner markgoho --url <issue url> --format json --jq .id`, which prints the new item's id.

Edit the right-hand column to match whatever vocabulary you actually use.
