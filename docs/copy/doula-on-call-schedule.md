# `/doula-on-call-schedule`: schedule on-call and backup coverage for births

**Draft of 2026-12-10, written on [#3089](https://github.com/markgoho/doula-cloud/issues/3089).** A job page under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), written in our words until an interview supplies a doula's. It is not final until pass one (a reviewer that did not write it) and pass two (the founder reading it aloud) are recorded on the pull request ([`docs/agents/copy-review.md`](../agents/copy-review.md)). The page is `site/src/routes/doula-on-call-schedule/`.

**Why this slug.** A doula who runs a team searches for the thing she does, and "on call" is her word for it, so the address says "doula on call schedule" and not the product's word, "roster". It is a free top-level slug under the scheme in `site/src/lib/searchPage.ts`.

**Who it is for.** The owner or admin of an agency who sets who is on call for a birth, and a doula who wants to know what the roster shows her.

## What the page may say, checked against trunk on 2026-12-10

| The fact | Where it was read |
|---|---|
| One screen, "Who is on call", for the whole practice, with each birth marked "Covered" or "Needs cover" | `app/src/routes/practices/[practiceId]/on-call/OnCallScreen.svelte`; `describeCoverage` in `app/src/lib/onCall.ts` |
| A birth with nobody on call on some days lists them: "Nobody on call" and the days | `OnCallScreen.svelte`, `coverBlock` and `holeDays`; `api/internal/oncall/coverage.go`, `UnstaffedDays` |
| A birth with no doula on it is listed as needing cover | `OnCallScreen.svelte` (`NO_DOULA`); GLOSSARY, "On-call window" |
| The roster can be read for tonight, this week, the next 7 days, the next 30 days or chosen days, and narrowed to births that need cover or to one doula | `OnCallScreen.svelte`, `DAYS_OPTIONS`, `NEEDS_COVER`, `ANY_DOULA` |
| On each birth, an owner or admin sets the days each attached doula is on call. A doula with no days set is on call for the whole window. A primary up to a day and a backup from the next day is how the two are said | `EngagementScreen.svelte`, `saveNarrowing`, `onCallDoulaRows`; `api/internal/oncall/mount.go`, `PUT .../attachments/{staffId}/on-call` behind `staffauth.OwnerAndAdmin`; GLOSSARY, "Narrowing" |
| Days that two doulas' days do not meet are named as nobody on call | `coverage.go`, `UnstaffedDays`; GLOSSARY, "Narrowing" |
| The window starts by the practice's rule, a week of pregnancy or the day a doula takes the birth, and ends on the day the pregnancy ended or the due date plus the days the practice allows | `onCallRuleSentence` in `onCall.ts`; GLOSSARY, "On-call window" |
| Births only. Postpartum care has no on-call days | `EngagementScreen.svelte`: "Postpartum care has no on-call days."; GLOSSARY, "On-call window" |
| A coverage gap is a stretch of hours inside the window in which one doula on the birth cannot be reached, with an optional reason and an optional covering doula who is already on that birth | GLOSSARY, "Coverage gap"; `api/internal/oncall/gap_handlers.go`, `CreateGapHandler` |
| A gap with nobody covering is listed as "cannot be reached ... nobody covering", and saving it sends a notification to the practice's owners and admins | `OnCallScreen.svelte`, `coverBlock`; `gap_handlers.go`, `recordSaved` and `queueGapNotice` |
| An owner or admin records a gap for any doula on the birth, and a doula only her own | `gap_handlers.go`, `mayWriteFor`; GLOSSARY, "Coverage gap" |
| It does not find a backup, and does not tell a backup anything. The only notification is the one to owners and admins when a gap is saved with nobody covering. Nothing fires on a clock | `gap_handlers.go`, `recordSaved`; `mount.go` (no other on-call notification); [ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md) |
| DoulaCloud opens in January 2027 | `CLAUDE.md`; the home page |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Schedule on-call and backup coverage for births \| DoulaCloud |
| Meta description | How to set who is on call and who is the backup for each birth, what DoulaCloud shows when a day has nobody, and what it leaves to you. |
| Last updated line | Printed by the frame from the page's date |

---

# Schedule on-call and backup coverage for births

If you run a team of doulas, each birth needs someone on call, and someone to back that doula up. DoulaCloud keeps that list and shows you the days nobody is on call.

DoulaCloud opens in January 2027, so you can't use it yet. The last section is how to hear when it does.

## Who is on call

One screen, called Who is on call, lists the births in your practice. Each birth says Covered or Needs cover.

Under a birth that needs cover, it lists the days nobody is on call, by date. A birth with no doula on it yet is listed too.

You can look at tonight, this week, the next 7 days, the next 30 days, or days you choose. You can narrow the list to births that need cover, or to one doula.

## Set a primary and a backup

On a birth, an owner or an admin sets the days each doula is on call. A doula with no days set is on call for the whole on-call window, which is the stretch of days when a doula can be reached for that birth.

To make one doula the primary and another the backup, set the primary's days to end on a day and the backup's to start on the next one. If the two don't meet, the days between them show as nobody on call.

Your practice sets when the window starts, either at a week of pregnancy or on the day a doula takes the birth. It ends on the day the pregnancy ended, or on the due date plus the days you allow.

## When a doula can't be reached

Say a doula on a birth will be at a wedding four hours away on Saturday night. Record those hours as a coverage gap, which is a stretch of hours inside the window when one doula can't be reached.

You can name a covering doula, who has to be on that birth already, or leave it open. A gap with nobody covering is listed on the roster as "nobody covering", and your practice's owners and admins get a notification.

An owner or an admin records a gap for any doula on the birth. If you're a doula, you record one for yourself.

## What it doesn't do

DoulaCloud doesn't find a backup. It doesn't send one to a birth, and it doesn't tell a backup that the primary can't be reached. It shows you a day with nobody on call when you open the roster, and you ask someone yourself.

It covers births only. Postpartum care has no on-call days.

## Hear when DoulaCloud opens

DoulaCloud opens in January 2027. Put your name down and I'll write to you when it does.

[the home page's waitlist card, unchanged]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | Names the job in the words a doula would search: on call, backup, births | ADR-0069; R13 |
| "keeps that list and shows you the days nobody is on call" | The one thing the roster is for, said with the gap it shows | GLOSSARY, "Coverage gap"; R7 |
| "so you can't use it yet" | No one can sign up today | `CLAUDE.md` |
| Who is on call | What the screen shows | The table above |
| Set a primary and a backup | A primary and a backup are two doulas' days that meet, as the model holds them | GLOSSARY, "Narrowing" |
| When a doula can't be reached | The hours-long coverage gap, with plain words beside the term | GLOSSARY, "Coverage gap"; R14 |
| What it doesn't do | R7: what is missing is said | `brand.md`, "Say what is not ready" |
| Hear when DoulaCloud opens | The home page's waitlist card, reused | `site/src/lib/components/WaitlistCard.svelte` |

**Not on the page, and why.** No adjective about the product, no competitor, no count and no claim about how an on-call arrangement feels to a doula: none is recorded (ADR-0047). "Narrowing" is the model's word and no screen shows it, so the page does not use it. "Roster" is used only for the list the app calls Who is on call.
