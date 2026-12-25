# Maya Okonkwo — solo birth doula

- **Archetype**: Owner + Admin + Doula in one person
- **Pronouns**: she/her
- **Surface**: staff app
- **Roles**: **Owner**, **Admin**, and **Doula** — all three on one membership
- **Entry point**: cold signup at `/signup`, then creates her own Practice

## Who she is

Maya is 34, certified six years, and works alone out of a spare room in Providence. She carries four to six birth Clients at a time and turns down more. Her current system is a paper folder per Client, a shared calendar, and a phone that does everything else. She lost an intake form last spring and has not trusted the folders since.

She is not afraid of software, but she is on call. Anything that needs a laptop and twenty quiet minutes will not get done.

## Why she comes to DoulaCloud

One place that holds the Client record, the Contract, the Birth Plan, and the messages, so that a 3 a.m. call does not start with hunting for a folder. She is also tired of chasing payment by text.

## How she uses a Care Plan

The founder knows the work and no doula has been asked ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)), so each line below says which kind it is ([#3050](https://github.com/markgoho/doula-cloud/issues/3050)).

- **When she opens it, and for what.** In the car before a prenatal, to read back what she was told, and again when labor starts. *From doulas' own words:* before a visit they scan their last notes on the phone, and do not want to go from app to app for it. What doulas write in public, read 2026-11-09 and 10 (ADR-0088 sets what may be used of it). *Hypothesis:* the second time, at 3 a.m.
- **Who writes it, and when.** She does, alone. *From doulas' own words:* the first intake is short, and the deeper questions come after the consultation. *Hypothesis:* she answers most of it at the first prenatal and adds a line after a Visit when something has changed. She never fills in the whole form twice.
- **What she has to find in seconds.** *From doulas' own words:* the partner's name and number, where the birth is, and who the provider and the backup are. The Engagement holds some of these outside the Care Plan. *Hypothesis:* from the Care Plan itself she wants the support people, how to get in, and the one worry this Client named. The facts doulas say they forget to ask are the partner's allergies, the pets, and the other children's names.
- **How it differs.** *Hypothesis:* the Care Plan is what is true until the birth, a Visit's notes are what happened that day, and the Birth Plan is the Client's, written to be handed to somebody else. "My notes" covers the first two when she talks.

## Primary journey

From an empty account to one live Engagement: create the Practice, add a Client, send the Contract for the Client to sign, fill the Care Plan and Birth Plan, get her Visits into the app, and invoice.

## Done looks like

A Client exists with a signed Contract, a completed Birth Plan the Client can read in the portal, at least one Visit, an open message thread, and an Invoice she can point at. She did all of it without asking anyone for help.

## Watch for

- She holds three roles at once. Nothing in the UI should make her switch context or re-authenticate to move between Owner work, Admin work, and Doula work.
- **She is not a test of role separation.** Signup grants all three roles in one statement (`signup.go:320`), so every permission boundary rides on Renata's invite flow instead. Do not let Maya's journey stand in for Priya's or Dee's.
- Signup, Practice creation, and the seeded default Plan Templates are her first three minutes. If the seeded templates are wrong for her, she must be able to edit them before she has any Client.
- She is the only Staff member, so wherever the app asks which Doula, the answer must default to her. Today the only such place is a Visit's `staffId`.
- **A Visit cannot be scheduled.** `visits` is `(engagement_id, staff_id, created_at)` — no date, no type, no notes (`00007_visit.sql`). Her Visits can be recorded after the fact and nothing more.
- **Signup grants 3 free credits** (`signup.go:312`) and starting work with a Client uses one (`billing.ConsumeCredit`). She carries four to six Clients, so she hits a paywall on her fourth — and no Stripe account exists to take her money.
- Billing setup (Stripe Connect) sits between her and getting paid, and no Stripe account exists yet — expect this leg to be blocked rather than broken.
