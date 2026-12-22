# `/doula-on-call-schedule`: scheduling on-call and backup coverage for births

**Draft of 2026-12-10, written on [#3089](https://github.com/markgoho/doula-cloud/issues/3089). Pass one applied the same day, and the founder's read-aloud the same day rewrote every line in his voice.** A job page under [ADR-0069](../adr/0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md), written in our words until an interview supplies a doula's. The page is `site/src/routes/doula-on-call-schedule/`.

**Why this slug.** A doula who runs a team searches for the thing she does, and "on call" is her word for it, so the address says "doula on call schedule" and not the product's word, "roster". It is a free top-level slug under the scheme in `site/src/lib/searchPage.ts`.

**Who it is for.** The owner or admin of an agency who sets who is on call for a birth, and a doula who wants to know what the On call screen shows.

**The voice.** The founder's, in the first person, as he writes email to a stranger: short sentences joined by "and", "but" or "so", a concrete example, a limit stated flatly. No sentence opens with a bare "It". "DoulaCloud opens in January 2027" is said once in the body.

**Corrected 2026-12-22.** The app's screen changed after the founder's read-aloud: it is titled On call, it has no Covered or Needs cover label, a coverage gap is called time away, and an owner or admin can send an Offer from it. The sentences naming those were rewritten, and have had neither pass of [copy review](../agents/copy-review.md).

## What the page may say, checked against trunk on 2026-12-22

| The fact | Where it was read |
|---|---|
| One screen, "On call", for the whole practice, with each birth drawn over the days and who is on call for it | `app/src/routes/practices/[practiceId]/on-call/OnCallScreen.svelte` |
| Days with nobody on call are a hole, which an owner or admin presses as "Add a Doula" (a solo practice's days away say "Find a backup") | `OnCallScreen.svelte`, `fillLabel`; `app/src/lib/components/organisms/OnCallBar.svelte` |
| A birth with no doula on it is listed with nobody on call | `api/internal/oncall/roster_build.go`; `roster_flags_test.go`, `TestRoster_ABirthWithNoDoulaIsListedOverTheDaysItsRuleWouldGive` |
| The screen can be read for tonight, the next 7 days or chosen days (it also has this week and the next 30 days, which the page leaves out), and narrowed to births needing cover or to one doula | `OnCallScreen.svelte`, `daysOptions`, "Needing cover", "Any Doula" |
| On each birth, an owner or admin sets the days each attached doula is on call. A doula with no days set is on call for the whole window. A primary up to a day and a backup from the next day is how the two are said | `engagements/[engagementId]/OnCallPane.svelte`, "Change days"; `api/internal/oncall/mount.go`, `PUT .../attachments/{staffId}/on-call` behind `staffauth.OwnerAndAdmin`; GLOSSARY, "Narrowing" |
| Days that two doulas' days do not meet are days with nobody on call | `coverage.go`, `UnstaffedDays`; GLOSSARY, "Narrowing" |
| The window starts by the practice's rule, a week of pregnancy or the day a doula takes the birth, and ends on the day the pregnancy ended or the due date plus the days the practice allows | `onCallRuleSentence` in `onCall.ts`; GLOSSARY, "On-call window" |
| Births only. Postpartum care has no on-call days | `EngagementScreen.svelte`: "Postpartum care has no on-call days."; GLOSSARY, "On-call window" |
| Time away (the glossary's coverage gap) is a stretch of hours inside the window in which one doula on the birth cannot be reached, with an optional reason and an optional covering doula who is already on that birth | `OnCallPane.svelte`, "Add time away"; GLOSSARY, "Coverage gap"; `api/internal/oncall/gap_handlers.go` |
| Time away with nobody covering is marked "Nobody covering" | `OnCallPane.svelte` |
| Saving time away with nobody covering emails every owner and admin. The subject is "DoulaCloud: a birth needs on-call cover" and the body links to the On call screen, behind sign-in. Naming a covering doula emails nobody | `api/internal/oncall/outbox.go`, `gapNoticeSubject` and `gapNoticeText`; `gap_handlers.go`, `recordSaved` |
| An owner or admin records time away for any doula on the birth, and a doula only their own | `gap_handlers.go`, `mayWriteFor`; GLOSSARY, "Coverage gap" |
| DoulaCloud does not pick a backup. An owner or admin chooses one with "Add a Doula", which puts an employee on call or sends a contractor an Offer by email. Days that two doulas' days do not meet send no email. Nothing fires on a clock | `app/src/lib/components/organisms/AvailableDoulasDrawer.svelte`; `api/internal/offer/outbox.go`; `gap_handlers.go`, `recordSaved`; [ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md) |
| DoulaCloud opens in January 2027 | `CLAUDE.md`; the home page |

## Other strings

| Where | Words |
|---|---|
| `<title>` | Scheduling on-call and backup coverage for births \| DoulaCloud |
| Meta description | How to set who is on call and who is the backup for each birth in DoulaCloud, and what you still do yourself. DoulaCloud opens in January 2027. |
| Last updated line | Printed by the frame from the page's date |

---

# Scheduling on-call and backup coverage for births

Each birth needs someone on call and someone to back that doula up. In DoulaCloud you set who is on call and who is the backup for each birth. Any day nobody is on call shows up on one screen.

DoulaCloud opens in January 2027, so you can't try this yet.

## Seeing who is on call

The On call screen shows each birth in your practice across the days, and who's on call. A birth with no doula on it yet shows there too, with nobody on call.

On days nobody is on call, an owner or an admin can press Add a Doula. In a solo practice, days you're away say Find a backup.

Look at tonight, the next 7 days, or days you pick, and filter to births that need cover or to one doula.

## Setting a primary and a backup

On a birth, an owner or an admin sets which days each doula is on call. A doula with no days set is on call for the whole on-call window, meaning the days a doula can be reached for that birth.

For a primary and a backup, end the primary's days on one day and start the backup's on the next. If the two don't meet, the days in between show as nobody on call.

Your practice chooses when the window starts, either at a week of pregnancy or on the day a doula takes the birth. The window ends on the day the pregnancy ended, or on the due date plus the days you allow.

## When a doula can't be reached

Say one of your doulas is at a wedding four hours away on Saturday night. Record those hours with Add time away. Time away is the stretch of hours inside the window when that doula can't be reached.

You can pick a covering doula who is already on that birth, or leave it open. If you leave it open, it says "Nobody covering" and your practice's owners and admins get an email saying a birth needs on-call cover, with a link to the screen.

Owners and admins can record time away for any doula on the birth. If you're a doula, you can record your own.

## What's still up to you

Finding a backup is up to you. DoulaCloud won't pick one, and naming a covering doula sends that doula no email. To bring someone new onto a birth, an owner or an admin presses Add a Doula, which puts a doula on call or sends a contractor an offer.

If the primary's and the backup's days don't meet, no email goes out. You'd see the missing day when you open the On call screen.

This is for births. Postpartum care has no on-call days.

## Get an email when DoulaCloud opens

Put your name down below and I'll write to you when it's open.

[the home page's waitlist card, unchanged]

---

## Why each part is there

| Part | What it is doing | The record |
|---|---|---|
| The headline | Names the job in the words a doula would search: on call, backup, births | ADR-0069; R13 |
| The first paragraph | The thing the screen is for, with the days it shows uncovered | GLOSSARY, "Coverage gap"; R7 |
| "so you can't try this yet" | No one can sign up today. The date is said here and nowhere else in the body | `CLAUDE.md` |
| Seeing who is on call | What the screen shows | The table above |
| Setting a primary and a backup | A primary and a backup are two doulas' days that meet, as the model holds them | GLOSSARY, "Narrowing" |
| When a doula can't be reached | The hours-long time away, with plain words beside the term, in an example said the way the founder would say it | GLOSSARY, "Coverage gap"; R14 |
| What's still up to you | R7: what is missing is said, as a limit stated flatly, and that days that don't meet send no email | `brand.md`, "Say what is not ready" |
| Get an email when DoulaCloud opens | The home page's waitlist card, reused | `site/src/lib/components/WaitlistCard.svelte` |

**Not on the page, and why.** No adjective about the product, no competitor, no count and no claim about how an on-call arrangement feels to a doula: none is recorded (ADR-0047). "Narrowing" is the model's word and no screen shows it, so the page does not use it. "Roster" is not used; the page says "the On call screen".
