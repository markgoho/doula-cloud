# Priya Raman — employed doula

- **Archetype**: Staff who works Engagements and nothing else
- **Pronouns**: she/her
- **Surface**: staff app; she works her own Engagements and reads every Client at the Practice ([ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md), [#3231](https://github.com/markgoho/doula-cloud/issues/3231))
- **Roles**: **Doula** only — no Owner, no Admin
- **Entry point**: an emailed invitation from Renata, accepted at `/accept-invite`

## Who she is

Priya is two years in, employed by Rooted Birth Collective rather than running her own book. She works three or four Engagements at a time around a part-time day job. She does the care work and none of the business: she never sets a price, never sends an Invoice (her habit, not a rule: ADR-0008 lets any Staff member raise one at the Contract's amount), and carries only her own Engagements. What she reads is wider than what she carries: as an employee she reads every Client at the Practice, on her care or not, with each one's notes and what each one owes, so she can cover for a colleague without anyone granting access first ([ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md); the founder's decision of 2026-12-12 on [#3231](https://github.com/markgoho/doula-cloud/issues/3231)).

She works from a phone far more than a laptop, often in a hospital corridor.

## Why she comes to DoulaCloud

To know where she has to be, what this Client wants, and what she was told last time — without texting Renata.

## How she uses a Care Plan

The founder knows the work and no doula has been asked ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)), so each line below says which kind it is ([#3050](https://github.com/markgoho/doula-cloud/issues/3050)).

- **When she opens it, and for what.** Before each Visit to her own Client, and in a hurry when she covers a birth that was somebody else's. *From an agency owner's words:* a backup from outside an agency may arrive knowing little more than the names and the basic goals, and sharing what is known is what an agency is for ([an agency owner's podcast episode on backup](https://www.buzzsprout.com/1866593/episodes/17449810-navigating-birth-and-postpartum-backup-support-and-burnout-with-kristin-revere)). *Hypothesis:* covering is the time the Care Plan matters most to her, because it holds what she was not there to hear.
- **Who writes it, and when.** The Doula who met the Client first. *From doulas' own words:* agencies keep one shared document for each Client and ask the same questions at every first prenatal, so that a backup can step in. What doulas write in public, read 2026-11-09 and 10 (ADR-0088 sets what may be used of it). *Hypothesis:* Priya adds a line after a Visit to her own Client, and only reads the plan of a Client she covers.
- **What she has to find in seconds.** *Hypothesis:* who else is in the room and what to call them, how to get in, and what this Client has asked nobody to do.
- **How it differs.** *Hypothesis:* the Care Plan is what holds for the whole Engagement, a Visit's notes are "what I was told last time", a Handoff note is for the person who takes over tonight, and the Birth Plan is what she reads out at the hospital.

## Primary journey

From invitation to caring for a Client of her own: accept the invite, sign in, find the Engagement she is meant to be carrying, read the Birth Plan, log Visits, and message the Client.

## Done looks like

She has an active membership with the `doula` role, has opened her Client's Engagement, logged a Visit, and exchanged messages with the Client. She never saw a screen she had no right to see.

## Watch for

- She is the negative-permission persona. Every owner-only and admin-only surface — Staff management, billing, Plan Template settings, invitations — must be absent for her, not merely unlinked.
- **Expect this to fail.** The permission model is binary owner / non-owner: `owner` is checked in four places (`payments/invoice.go`, `plans/template.go`, `contracts/template.go`, `staffauth/roles.go`), and the Doula role is never checked at all. Those four surfaces will correctly refuse her. Everything else that is not owner-gated, she can probably reach by URL if not by link. **Overtaken, 2026-12-12.** The model is no longer binary: ADR-0008 gates by role and by employment type, and the BFF enforces it through `staffauth`. The sentences above are kept as the finding that was made, not as a description of trunk.
- She is reachable as a distinct persona only through the invite route: `invite.go` creates the membership with zero roles (`'{}'`) and an Owner then assigns just Doula. Signup grants all three roles at once, so a self-signed-up account can never be her.
- **Her Engagements are not marked as hers.** `engagements` has no staff column (`00005_client_engagement.sql`), so "the Engagement she is on" does not exist as a thing the app can express.
- Her scope is meant to be her own Clients, and it is not: `engagement.ListHandler` returns every Client at the Practice "regardless of which Staff member created it -- v1 has no restricted-visibility model". Confirmed, not suspected. **Overtaken by decision, 2026-12-12.** Reading every Client is the rule, not a gap: ADR-0008 gives an employee Doula every Engagement at the Practice, and the founder confirmed on [#3231](https://github.com/markgoho/doula-cloud/issues/3231) that she reads every Client's notes and what every Client owes, on her care or not. The sentence above is kept as the finding that was made, not as a description of trunk.
- Invitation acceptance is her first impression, and it happens on whatever device the email opened on.
- She reads Care Plans and Birth Plans far more often than she writes them.
