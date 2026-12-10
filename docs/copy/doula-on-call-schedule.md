# `/doula-on-call-schedule`: schedule on-call and backup coverage for births

**Draft of 2026-12-10, written on [#3089](https://github.com/markgoho/doula-cloud/issues/3089); pass one applied the same day.** A job page under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), written in our words until an interview supplies a doula's. It is not final until pass two (the founder reading it aloud) is recorded on the pull request ([`docs/agents/copy-review.md`](../agents/copy-review.md)). The page is `site/src/routes/doula-on-call-schedule/`.

**Why this slug.** A doula who runs a team searches for the thing she does, and "on call" is her word for it, so the address says "doula on call schedule" and not the product's word, "roster". It is a free top-level slug under the scheme in `site/src/lib/searchPage.ts`.

**Who it is for.** The owner or admin of an agency who sets who is on call for a birth, and a doula who wants to know what the Who is on call screen shows.

## What the page may say, checked against trunk on 2026-12-10

| The fact | Where it was read |
|---|---|
| One screen, "Who is on call", for the whole practice, with each birth marked "Covered" or "Needs cover" | `app/src/routes/practices/[practiceId]/on-call/OnCallScreen.svelte`; `describeCoverage` in `app/src/lib/onCall.ts` |
| A birth with nobody on call on some days lists them: "Nobody on call" and the days | `OnCallScreen.svelte`, `coverBlock` and `holeDays`; `api/internal/oncall/coverage.go`, `UnstaffedDays` |
| A birth with no doula on it is listed as needing cover | `OnCallScreen.svelte` (`NO_DOULA`); GLOSSARY, "On-call window" |
| The screen can be read for tonight, the next 7 days or chosen days (it also has this week and the next 30 days, which the page leaves out), and narrowed to births that need cover or to one doula | `OnCallScreen.svelte`, `DAYS_OPTIONS`, `NEEDS_COVER`, `ANY_DOULA` |
| On each birth, an owner or admin sets the days each attached doula is on call. A doula with no days set is on call for the whole window. A primary up to a day and a backup from the next day is how the two are said | `EngagementScreen.svelte`, `saveNarrowing`, `onCallDoulaRows`; `api/internal/oncall/mount.go`, `PUT .../attachments/{staffId}/on-call` behind `staffauth.OwnerAndAdmin`; GLOSSARY, "Narrowing" |
| Days that two doulas' days do not meet are named as nobody on call | `coverage.go`, `UnstaffedDays`; GLOSSARY, "Narrowing" |
| The window starts by the practice's rule, a week of pregnancy or the day a doula takes the birth, and ends on the day the pregnancy ended or the due date plus the days the practice allows | `onCallRuleSentence` in `onCall.ts`; GLOSSARY, "On-call window" |
| Births only. Postpartum care has no on-call days | `EngagementScreen.svelte`: "Postpartum care has no on-call days."; GLOSSARY, "On-call window" |
| A coverage gap is a stretch of hours inside the window in which one doula on the birth cannot be reached, with an optional reason and an optional covering doula who is already on that birth | GLOSSARY, "Coverage gap"; `api/internal/oncall/gap_handlers.go`, `CreateGapHandler` |
| A gap with nobody covering is listed as "cannot be reached ... nobody covering" | `OnCallScreen.svelte`, `coverBlock`; `coveringWords` in `onCall.ts` |
| Saving a gap with nobody covering emails every owner and admin. The subject is "DoulaCloud: a birth needs on-call cover" and the body links to who is on call, behind sign-in | `api/internal/oncall/outbox.go`, `gapNoticeSubject` and `gapNoticeText`; `gap_handlers.go`, `recordSaved` |
| An owner or admin records a gap for any doula on the birth, and a doula only her own | `gap_handlers.go`, `mayWriteFor`; GLOSSARY, "Coverage gap" |
| It does not find a backup and does not message one. The only email is the one to owners and admins when a gap is saved with nobody covering, so days that two doulas' days do not meet send none. Nothing fires on a clock | `gap_handlers.go`, `recordSaved`; `mount.go` (no other on-call notification); [ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md) |
| DoulaCloud opens in January 2027 | `CLAUDE.md`; the home page |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Schedule on-call and backup coverage for births \| DoulaCloud |
| Meta description | Who is on call and who is the backup for each birth, what DoulaCloud shows when a day has nobody, and what it doesn't do. It opens in January 2027. |
| Last updated line | Printed by the frame from the page's date |

---

# Schedule on-call and backup coverage for births

Each birth needs someone on call, and someone to back that doula up. DoulaCloud keeps who is on call for each birth and shows you the days nobody is.

DoulaCloud opens in January 2027, so you can't use it yet.

## Who is on call

One screen, called Who is on call, lists the births in your practice. Each birth says Covered or Needs cover.

Under a birth that needs cover, it lists the days nobody is on call. A birth with no doula on it yet shows as needing cover.

You can look at tonight, the next 7 days, or days you choose. You can narrow the list to births that need cover, or to one doula.

## Make one doula the backup

On a birth, an owner or an admin sets the days each doula is on call. A doula with no days set is on call for the whole on-call window, which is the stretch of days when a doula can be reached for that birth.

To make one doula the primary and another the backup, set the primary's days to end on a day and the backup's to start on the next one. If the two don't meet, the days between them show as nobody on call.

Your practice sets when the window starts, either at a week of pregnancy or on the day a doula takes the birth. It ends on the day the pregnancy ended, or on the due date plus the days you allow.

## When a doula can't be reached

Say a doula on a birth will be at a wedding four hours away on Saturday night. Record those hours as a coverage gap, which is a stretch of hours inside the window when one doula can't be reached.

You can name a covering doula, who has to be on that birth already, or leave it open. A gap with nobody covering is listed on the Who is on call screen as "nobody covering", and your practice's owners and admins get an email that says a birth needs on-call cover, with a link to that screen.

An owner or an admin records a gap for any doula on the birth. If you're a doula, you record one for yourself.

## What it doesn't do

It doesn't find a backup or send one to a birth, and it doesn't message the backup doula. You ask someone yourself.

A day nobody is on call because the days don't meet sends no email. You see it on the Who is on call screen.

It covers births only. Postpartum care has no on-call days.

## Hear when DoulaCloud opens

DoulaCloud opens in January 2027. Put your name down and I'll write to you when it opens.

[the home page's waitlist card, unchanged]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | Names the job in the words a doula would search: on call, backup, births | ADR-0069; R13 |
| "keeps who is on call for each birth and shows you the days nobody is" | The one thing the screen is for, said with the gap it shows | GLOSSARY, "Coverage gap"; R7 |
| "so you can't use it yet" | No one can sign up today | `CLAUDE.md` |
| Who is on call | What the screen shows | The table above |
| Make one doula the backup | A primary and a backup are two doulas' days that meet, as the model holds them | GLOSSARY, "Narrowing" |
| When a doula can't be reached | The hours-long coverage gap, with plain words beside the term | GLOSSARY, "Coverage gap"; R14 |
| What it doesn't do | R7: what is missing is said, including that days that don't meet send no email | `brand.md`, "Say what is not ready" |
| Hear when DoulaCloud opens | The home page's waitlist card, reused | `site/src/lib/components/WaitlistCard.svelte` |

**Not on the page, and why.** No adjective about the product, no competitor, no count and no claim about how an on-call arrangement feels to a doula: none is recorded (ADR-0047). "Narrowing" is the model's word and no screen shows it, so the page does not use it. "Roster" is not used; the page says "the Who is on call screen".
