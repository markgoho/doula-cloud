# `/doula-on-call-schedule`: on call and a backup

**Rewritten 2026-12-25 under [ADR-0088](../adr/0088-a-site-page-starts-with-the-readers-problem-in-words-doulas-share.md).** First written 2026-12-10 on [#3089](https://github.com/markgoho/doula-cloud/issues/3089), and read aloud by the founder that day. He has not read this version aloud yet.

**The reader:** a solo birth doula, alone or with a backup. **Where the page starts:** feels the problem. **Where it ends:** ready to try it, at the waitlist until DoulaCloud opens and at signup from then.

The price is printed from `creditPrice` in `site/src/lib/legal.ts`, never typed.

**The voice.** The founder's, in the first person. No pronoun stands for a doula or a Client.

**Why this address.** A doula searches for "on call", so the address says "doula on call schedule" and not the product's word, "roster". An agency's version of the same worry is `/contractor-doulas`.

## What the page may say, checked against trunk on 2026-12-22, and the days each doula holds on 2026-12-23

| The fact | Where it was read |
|---|---|
| One screen, "On call", for the whole practice, with each birth drawn over the days and who is on call for it | `app/src/routes/practices/[practiceId]/on-call/OnCallScreen.svelte` |
| Days with nobody on call are a hole, which an owner or admin presses as "Add a Doula" (a solo practice's days away say "Find a backup") | `OnCallScreen.svelte`, `fillLabel`; `app/src/lib/components/organisms/OnCallBar.svelte` |
| A birth with no doula on it is listed with nobody on call | `api/internal/oncall/roster_build.go`; `roster_flags_test.go`, `TestRoster_ABirthWithNoDoulaIsListedOverTheDaysItsRuleWouldGive` |
| The screen can be read for tonight, the next 7 days or chosen days (it also has this week and the next 30 days, which the page leaves out), and narrowed to births needing cover or to one doula | `OnCallScreen.svelte`, `daysOptions`, "Needing cover", "Any Doula" |
| On each birth, an owner or admin sets the days each attached doula is on call. A doula with no days set is on call for the whole window. A primary up to a day and a backup from the next day is how the two are said | `engagements/[engagementId]/on-call-days/+page.svelte`; `api/internal/oncall/mount.go`, `PUT .../on-call-days` behind `staffauth.OwnerAndAdmin`; GLOSSARY, "Narrowing" |
| Days that two doulas' days do not meet are days with nobody on call | `coverage.go`, `UnstaffedDays`; GLOSSARY, "Narrowing" |
| Two doulas on one birth can alternate nights or weeks. An owner or admin chooses who is first, nights or weeks, and the first day, and the days are filled in to the end of the window. Each stretch can be changed before and after it is saved. The screen says "Every other night" and "Every other week" | `engagements/[engagementId]/on-call-days/+page.svelte`; `app/src/lib/onCallDays.ts`, `alternate`; GLOSSARY, "Narrowing" |
| An owner or admin sets the time on call changes over, and a day on call runs from that time to the same time the next day. It is 8:00 AM until the practice changes it, and the page gives 8am as an example | `settings/on-call/+page.svelte`, "On call changes over at"; `api/internal/practicetimezone/oncallday.go`; GLOSSARY, "On-call day" |
| Both doulas read who is on call tonight and each other's days, an employee and a contractor alike | `RosterHandler` in `api/internal/oncall/roster.go`, `AnyStaff`. Walked as Marisol Terrazas (employee) and Lena Vasquez (contractor), who read the same days for Morgan Grier |
| A doula records their own time away and picks the other doula on the birth to cover it, and both then read the covering doula as on call | `OnCallPane.svelte`, "Who is covering"; `gap_handlers.go`. Walked as Marisol, with Lena covering tonight |
| The window starts by the practice's rule, a week of pregnancy or the day a doula takes the birth, and ends on the day the pregnancy ended or the due date plus the days the practice allows | `onCallRuleSentence` in `onCall.ts`; GLOSSARY, "On-call window" |
| Births only. Postpartum care has no on-call days | `EngagementScreen.svelte`: "Postpartum care has no on-call days."; GLOSSARY, "On-call window" |
| Time away (the glossary's coverage gap) is a stretch of hours inside the window in which one doula on the birth cannot be reached, with an optional reason and an optional covering doula who is already on that birth | `OnCallPane.svelte`, "Add time away"; GLOSSARY, "Coverage gap"; `api/internal/oncall/gap_handlers.go` |
| Time away with nobody covering is marked "Nobody covering" | `OnCallPane.svelte` |
| Saving time away with nobody covering emails every owner and admin. The subject is "DoulaCloud: a birth needs on-call cover" and the body links to the On call screen, behind sign-in. Naming a covering doula emails nobody | `api/internal/oncall/outbox.go`, `gapNoticeSubject` and `gapNoticeText`; `gap_handlers.go`, `recordSaved` |
| An owner or admin records time away for any doula on the birth, and a doula only their own | `gap_handlers.go`, `mayWriteFor`; GLOSSARY, "Coverage gap" |
| DoulaCloud does not pick a backup. An owner or admin chooses one with "Add a Doula", which puts an employee on call or sends a contractor an Offer by email. Days that two doulas' days do not meet send no email. Nothing fires on a clock | `app/src/lib/components/organisms/AvailableDoulasDrawer.svelte`; `api/internal/offer/outbox.go`; `gap_handlers.go`, `recordSaved`; [ADR-0038](../adr/0038-overdue-is-derived-and-notifies-nobody.md) |
| DoulaCloud opens in January 2027 | `CLAUDE.md`; the home page |
| A solo doula's days away with nobody covering offer "Find a backup": an email address, the births, and a fee for each. It sends an Offer for each birth, open for seven days | `on-call/FindBackupDrawer.svelte`; `app/src/lib/findBackup.ts`; `api/internal/offer/offer.go`, `Lifetime` (read 2026-12-25) |
| The Handoff screen has the client's phone number, handoff notes, who is on call, new messages, the last Visit's note, the birth plan and the care plan. It has no address | `engagements/[engagementId]/handoff/+page.svelte` (read 2026-12-25) |

## Other strings

| Where | Words |
|---|---|
| `<title>` | On-call schedules and backup for doulas — DoulaCloud |
| Meta description | Put your backup on a birth before you need one, and see which days nobody is on call. DoulaCloud is software for running a doula practice, and it opens in January 2027. |

## On the day DoulaCloud opens

| Here | From that day |
|---|---|
| ", and it opens in January 2027" in the first screen | Cut. The button becomes **Take my first three births free**, to signup |
| The waitlist panel | Heading "Try it on your next three births". "You can set up your practice without a credit card. Add your next client and start there." The same button |
| ", and it opens in January 2027" in the meta description | Cut |

---

# You're at one birth when another client calls

Your backup said yes in a text two months ago. Now your backup needs a phone number and a birth plan, and you're in a delivery room.

In DoulaCloud, you put your backup on the birth ahead of time. When you call, your backup opens that birth on a phone and reads it.

DoulaCloud is software for running a doula practice, and it opens in January 2027.

**[Join the waitlist]**, to the form at the foot of the page.

## Put your backup on the birth early

Say you have a wedding in three weeks. You add the hours you're away, and DoulaCloud shows that nobody is on call.

Press Find a backup, type the other doula's email address, choose which births, and say what you'll pay for each one. The other doula has seven days to say yes or no. If you don't hear back, the offer closes and you can ask someone else.

Your backup makes a free sign-in and doesn't pay DoulaCloud anything. You don't pay more either.

## What your backup reads

One screen has what a doula walking in needs: your client's phone number, new messages, your notes from the last visit, and the birth plan.

Your backup sees only the births you've agreed on. Before saying yes, that's a first initial, the area, the due date and the fee.

## Days nobody is on call

The On call screen lists your births, with a bar for the days each one is on call. A gap in the bar is a day with nobody.

You choose when on call starts, such as at 37 weeks, and how many days past the due date it can run.

## If two of you share births

If you and another doula are both on a birth, you can set which days each of you is on call. You could be on call through March 10, and the other doula from March 11.

You can also alternate nights or weeks. You pick who goes first, and DoulaCloud fills in the days. If you change over at 8am, whoever has Monday night is on call from 8am Monday to 8am Tuesday.

You can each see who's on call tonight and whose days come next.

## What's still up to you

DoulaCloud won't find a backup for you, and it doesn't call or text one. If a client calls you at 2 a.m. and you can't go, you still phone your backup yourself.

If your backup is already on a birth, DoulaCloud doesn't send an email about your time away. Tell your backup yourself.

This is for births. Postpartum care has no on-call days.

## What it costs

A Credit is $20, and one Credit covers one birth. Your first three births are free. There's no monthly fee, and sales tax is added where it applies.

If you leave, you can download everything and delete your practice yourself.

[How paying by the birth works](/pay-per-birth)

Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens, you can set up your practice without a credit card.

[The waitlist card, headed "Join the waitlist", as on `/pay-per-birth`.]

---

## Why each part is there

| Part | What it is doing |
|---|---|
| The headline and the first line | The moment this reader fears: two births at once, and the backup with nothing to read |
| Put your backup on the birth early | The yes, the fee and the way in are settled weeks ahead, and an unanswered offer is said |
| What your backup reads | What a doula walking in needs, and that the reader's other clients stay private |
| If two of you share births | A pair's way of working, placed late so a doula working alone can skip it |
| What's still up to you | DoulaCloud does not find, call or email a backup in the cases named |

**Not on the page.** The address of the birth, because the Handoff screen does not show it. Anything about what the family is told, because the portal does not say who is on call. "Narrowing" and "roster" are not words a doula says.
