# Hannah Sorensen — from a link in a text message to a Birth Plan in her hand

- **Persona**: [first-time-client.md](../personas/first-time-client.md)
- **Goal**: one thread with her doula, and her preferences written down somewhere she can hand to a hospital
- **Entry point**: a portal invitation link, accepted at `/portal/accept-invite#token=…`
- **Done looks like**: a portal account, a signed Contract, a Birth Plan she has read and printed, a thread with traffic both ways, and an Engagement that reflects where she actually is

She is the full-arc Client: the only Persona who walks every client-facing screen the product has. Where her path crosses Nadia Haddad's, Nadia's map was walked first ([loss-client.md](loss-client.md)).

## Moment of truth

**Stage 6 — printing the Birth Plan and handing it to a stranger in scrubs.** This is the only moment the product leaves the screen and enters the room where the birth happens. It is also the moment the document's authorship shows: she is handing over a page written *about* her by someone else, which she could read but never correct (HS-G2).

## Words

| Domain term | What Hannah says | Note |
| --- | --- | --- |
| Engagement | "Maya", "my doula" | The register says **my care** / "Your care". The portal says "Engagement" — [#212](https://github.com/markgoho/doula-cloud/issues/212) |
| Engagement status | "am I still…?" | She is shown the raw enum (`intake`) — [#212](https://github.com/markgoho/doula-cloud/issues/212) |
| Birth Plan | "my birth plan" | Matches — and it is the one thing she thinks of as **hers**, which the product does not agree with |
| Contract | "the paperwork" | |
| Visit | "when she comes over" | No client-facing surface at all (`GLOSSARY.md`) |
| Client portal | "the doula site" | She has one prior reference point, her dentist's portal, and she disliked it |
| Due date | "I'm 18 weeks" | The product holds no due date and shows her the date her care was **created** instead (**MO-G3**) |

## Stages

### Stage 1 — Getting invited

**Thinking**: "Is this real?" **Pain points**: there is no email infrastructure at all (`portalinvite/invite.go`, InviteResponse doc comment), so the invite endpoint hands Maya a raw one-time token and Maya pastes a URL into a text message. Hannah, who is pregnant and reading everything, receives an unbranded link with a token in it from a small business, and has no way to verify it. This is **RA-G1**'s root and **PR-G7**'s shape, in the population where a phishing-shaped link lands hardest — cited, not re-filed.

- **1.1** — Maya calls `POST /api/practices/{id}/engagements/{id}/portal-invite` from the Engagement page and gets back `{clientPortalUserId, inviteToken}`.
- **1.2** — Maya sends `…/portal/accept-invite#token=<token>` by hand.

### Stage 2 — Making an account

**Thinking**: "That's it?" **Pain points**: none — #617 (ADR-0026) closed HS-G1 along with the account-mode question it named. A Client has no password, so accepting an invitation is nothing but pressing **Continue**, with no email or password to enter.

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 1 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **2.1** — Open `/portal/accept-invite#token=…`. With no token the page shows "Missing invite token" and nothing else.
- **2.2** — Press **Continue** (`POST /api/portal/accept-invite`). The session cookie is set on that response (#145).
- **2.3** — `GET /api/portal/session` → one Engagement → redirect straight to it.

### Stage 3 — The first screen

**Thinking**: "OK. So what is here?" **Pain points**: the heading is **"Welcome to Rooted Birth Collective"** — the Practice's name, not hers, and unconditional forever (NH-G4). Under it: **Status: `intake`** (raw enum, [#212](https://github.com/markgoho/doula-cloud/issues/212)) and **Created**, a date that means nothing to her — the product has no due date to show instead (**MO-G3**). Then two links and the message thread. There is no explanation of what any of it is for.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 5 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **3.1** — `GET /api/portal/engagements/{id}` → `practiceName`, `status`, `createdAt`.
- **3.2** — See the **Birth Plan** and **Contract** links.
- **3.3** — The page registers a push subscription once per device, fire-and-forget (#61) — she is never told this, and there is no notification setting anywhere.

### Stage 4 — Signing the Contract

**Thinking**: "This is the bit that makes it official." **Pain points**: none in the flow itself — this is the strongest screen in the portal. The ordering around it is implicit: Maya cannot get a signature before sending the invite, and nothing on the Staff side says so (**MO-G6**). A Draft Contract is invisible here — RLS gives her no row and the page says "No Contract has been sent for this Engagement yet", which is the right message.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **4.1** — Open the Contract link (`GET .../contract`) → prose with merge-field values and `Status: sent`.
- **4.2** — Type her full legal name, tick the attestation, submit (`POST .../contract/sign`). The page re-renders at `signed`.
- **4.3** — Try to keep a copy. **She cannot from this page**: the signed-PDF endpoint is routed (`main.go:226`) and never linked (HS-G3).

### Stage 5 — Reading the Birth Plan

**Thinking**: "That's not quite what I said about the epidural." **Pain points**: the Birth Plan is **staff-drafted and read-only to her** (`GLOSSARY.md`). Her only route to a correction is to type it into the message thread and hope it is transcribed. The document she will hand to a hospital is one she cannot author, cannot annotate, and cannot confirm she has read (HS-G2). Before Maya fills it in, the page says "No Birth Plan has been created for this Engagement yet" — with no indication of whether one is coming, or when. She reads it on the screen she prints it from (stage 6), which carries three decisions, each a recorded choice: **Print** and **Download birth plan (PDF)** side by side (the founder's decision on [#306](https://github.com/markgoho/doula-cloud/issues/306), 2026-09-07), and **I've read this** after the plan, the one primary (acknowledgment only, the founder's decision on [#301](https://github.com/markgoho/doula-cloud/issues/301), 2026-09-07, placed by [#2036](https://github.com/markgoho/doula-cloud/issues/2036)). Correcting it herself is what #301 declined for v1. Telling Maya is the thread, one tap away in the portal's top bar, which is not counted, like the Back link.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **5.1** — Open the Birth Plan link (`GET .../birth-plan`) → the filled Instance, read-only.
- **5.2** — Message Maya about the two things she wants changed.

### Stage 6 — Print it and hand it over — moment of truth

**Thinking**: "Please read this." **Pain points**: the mechanism works — a real print stylesheet hides the Back link, the Print button, and the chrome (`birth-plan/+page.svelte`, `@media print`). What is missing is everything around it: no PDF, no share link, no way for the hospital to receive it except paper she remembered to print in advance, and no way for Maya to hand it over on her behalf (**PR-G5**, from the Doula's side of the same moment). She prints from the screen she read it on (stage 5), with the same three decisions. **I've read this** is gone once she has confirmed, and back after a Staff edit changes the answers (#301), so a first print, cold, can meet all three.

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **6.1** — Open the Birth Plan on her phone or laptop and press **Print**.
- **6.2** — Hand the paper over.

### Stage 7 — Living in the thread

**Thinking**: "Is it normal that…?" **Pain points**: none identified — this is the part of the product built for her. Messages are immutable and kept as a permanent record (`GLOSSARY.md`, ADR-0002), attachments are supported both ways with inline image previews, older messages page in on demand, and a content-free push wakes a fetch so a new Message appears without a reload. What she is never told is that the push is not an alarm: ADR-0002 is explicit that it is not a substitute for a phone call in a time-critical moment, and nothing on screen says so (HS-G4).

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **320px**: yes (ADR-0024)

- **7.1** — Send a message at 11pm from her phone, optionally with a photo (`POST .../messages`, `multipart/form-data`).
- **7.2** — Receive Maya's reply in the same thread; the open tab refetches on the push message (#61).
- **7.3** — Scroll back through the whole Engagement's history ("Load older").

### Stage 8 — Birth, and afterwards

**Thinking**: "Everything's different now." **Pain points**: the birth itself is staff-only (ADR-0015), so the portal says nothing about it. Once the outcome is recorded, **Your care** drops the due date and says nothing in its place (HS-G11), and the Birth Plan link stays where it was. **Your visits** shows her Visits and who is coming, and the care phase follows the first scheduled Visit (**MO-G4**, closed). Walked 2026-11-01, she read the page as "exactly like it did when I was pregnant".

**Budget**:

* **Screens**: 1 (Hick's Law, Flow)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **320px**: yes (ADR-0024)

- **8.1** — Open the portal. It looks as it did at 18 weeks, but with no due date (HS-G11).

### Stage 9 — Her partner asks for the login

**Thinking**: "Just use mine, I suppose." **Pain points**: `GLOSSARY.md` names portal access for a second person a **future extension of Client**, not a new entity, so there is no invite flow built for one. What actually stops Maya from sending a second invite is not the schema — `client_portal_users` now allows more than one `(identity_uid, client_id)` pair (#819) — it is `invite()` itself (`portalinvite/invite.go`), which reads the row by `client_id` and answers an already-accepted Client with "this client already has portal access", a handler rule guarding the one Portal Account Hannah holds. The path nobody designed is not password-sharing — a Client has no password to share (ADR-0026) — it is sharing the mailbox that receives her sign-in links (HS-G5).

**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 3 (Hick's Law, Miller's Law)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)

- **9.1** — No step. There is nothing to click.

## Gaps found

| ID | Stage | Layer | Gap | Issue |
| --- | --- | --- | --- | --- |
| HS-G1 | 2 | Experience | **Closed 2026-09-20, [#1244](https://github.com/markgoho/doula-cloud/issues/1244).** Already implemented by #617 (ADR-0026): the accept-invite screen has no account-mode question left to get wrong — a single **Continue** button, no "new here" / "already have an account" choice. | [#300](https://github.com/markgoho/doula-cloud/issues/300) |
| HS-G2 | 5, 6 | Both | The Birth Plan is hers in every sense except authorship: staff-drafted, read-only to the Client, with no comment, no suggested edit, and no acknowledgment that she has read it. The correction route is the message thread and a re-type by Staff. | [#301](https://github.com/markgoho/doula-cloud/issues/301) |
| HS-G3 | 4 | Interaction | The Client cannot get a copy of what she signed. `GET /api/portal/engagements/{id}/contract/pdf` is routed (`main.go:226`) but nothing in `portal/…/contract/+page.svelte` links it. | [#302](https://github.com/markgoho/doula-cloud/issues/302) |
| HS-G4 | 3, 7 | Experience | Push is registered silently on first landing and can never be reviewed, muted, or explained. There is no notification setting, and nothing tells her that a push is not an alarm (ADR-0002). Nadia's NH-G7 is the same absence at its cruellest. | [#303](https://github.com/markgoho/doula-cloud/issues/303) |
| HS-G5 | 9 | Both | **Decided 2026-12-23 ([#3941](https://github.com/markgoho/doula-cloud/issues/3941)), built on [#4243](https://github.com/markgoho/doula-cloud/issues/4243), not yet walked:** she invites one person, who signs in with their own login ([ADR-0083](../adr/0083-a-client-gives-one-other-person-their-own-way-into-the-portal.md)). As found: a second person cannot be given portal access. No invite flow, no guest role, no read-only share of the Birth Plan — `invite()` refuses a second invitation on an already-accepted Client at the handler level (`portalinvite/invite.go`), not the schema, which now allows more than one `(identity_uid, client_id)` pair. Partners are onboarded by sharing the mailbox that receives Hannah's sign-in links instead. `GLOSSARY.md` marks a second Portal Account a future extension of Client. | [#304](https://github.com/markgoho/doula-cloud/issues/304) |
| HS-G6 | 4, 7 | Interaction | Retrieving a stored object 500s outright — the write succeeds and the object is present in the store, but nothing can read it back. Confirmed on both the signed Contract PDF (`GET .../contract/pdf`, sharpening HS-G3: fixing the missing link would not fix this) and a message attachment, in both directions. `objectstore.GCSStore.Get` (`api/internal/objectstore/gcs.go`) is backed by a `storage.Client` built with no options (`main.go:263`); whether this also breaks against real GCS or is local-emulator-only is unverified — walked at [#240](https://github.com/markgoho/doula-cloud/issues/240). | [#305](https://github.com/markgoho/doula-cloud/issues/305) |
| HS-G7 | 6 | Interaction | The Birth Plan has no export mechanism of its own beyond the browser's **Print** — no PDF, no share link, from the Client's own side. Distinct from PR-G5, which is the same absence from the Doula's side of the same moment. Walked at [#240](https://github.com/markgoho/doula-cloud/issues/240). | [#306](https://github.com/markgoho/doula-cloud/issues/306) |
| HS-G8 | 5, 6 | Experience | **Closed by a budget change, and walked 2026-11-01 ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): 3 on both stages at 390x844, and 2 once she confirmed.** Failed budget steps, one screen: `**Decisions**: 2 (Hick's Law, Miller's Law)` on stage 5 — measured 3 — and `**Decisions**: 1 (Hick's Law, Miller's Law)` on stage 6 — measured 2 once read, 3 before. The portal's Birth Plan page shows **Print**, **Download Birth Plan (PDF)** and **I've read this** together; stages 5 and 6 share it. Walked at [#2172](https://github.com/markgoho/doula-cloud/issues/2172). Both budgets are now 3, because recorded decisions chose each of the three controls: the PDF beside **Print** ([#306](https://github.com/markgoho/doula-cloud/issues/306)), and **I've read this** as the one thing she may do about the plan's content ([#301](https://github.com/markgoho/doula-cloud/issues/301)), after the plan as the one primary ([#2036](https://github.com/markgoho/doula-cloud/issues/2036)). #301 and #306 predate the budgets ([#1683](https://github.com/markgoho/doula-cloud/issues/1683), 2026-10-02), which were set without counting them. No build reaches 1 on stage 6 without undoing #306, and stage 5's 2 named a correction #301 declined. Decisions stay counted per screen, the largest count seen ([`docs/test-plans/README.md`](../test-plans/README.md)), not per stage task. The reason is in stages 5 and 6's Pain points. | [#2208](https://github.com/markgoho/doula-cloud/issues/2208) |
| HS-G9 | 6 | Both | **Closed. Hannah's half was walked 2026-11-01 and reads yes ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)): the portal page, its print and its PDF, and Maya's print and PDF, each name her, Maya, Okonkwo Birth Support and the day an answer last changed. Priya Raman's 6.B-confirmation (`employed-doula.md`) was walked 2026-11-01 too and reads yes: Priya's **Print for the hospital** page, its print rendering and its PDF each name Camille Boyd, Priya Raman, Rooted Birth Collective and "Last changed Nov 1, 2026"; a save that changed nothing left `changed_at` alone, and ticking one answer moved it to that save.** Failed budget step: `**Confirmation**: yes (Peak-End Rule)` — measured no. The printed Birth Plan and its PDF, from the portal, say "Birth Plan" and the answers and nothing else: not her name, not her Practice, not when it last changed. The Doula's printout says "Hannah's Birth Plan" and when the Engagement was created. The stranger in scrubs cannot tell whose it is. Walked at [#2172](https://github.com/markgoho/doula-cloud/issues/2172). Every Birth Plan, printed or downloaded, from the portal or the Practice side, now opens with **Name** (her legal name, the document name ADR-0017 keeps), **Doula** (who is on the Engagement: every open, granted Attachment, the set and the label the Engagement hub's own Doula row uses, **Doulas** for more than one, and no row while nobody is; [#2355](https://github.com/markgoho/doula-cloud/issues/2355), from three Client persona consults), **Practice** (the Practice's name) and **Last changed**, the day the plan's answers last changed, in the Practice's zone. That day is stored on the plan (`plan_instances.changed_at`), moves only when an answer changes, and is the plan's start before any answer is saved. The Practice-side page no longer says when the Engagement was created. One BFF reader builds them for the page and the PDF alike. | [#2209](https://github.com/markgoho/doula-cloud/issues/2209) |
| HS-G10 | 7 | Experience | **Closed. Hannah's half was walked 2026-11-01 and reads yes ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)) at 390x844: the sent status, focus kept on **Send**, and the Offline refusal that keeps the draft. Nadia Haddad's 7.B-confirmation (`loss-client.md`), which cites this gap, was walked 2026-11-01 too and reads yes at 390x844 after the loss: the same status, nothing in it assuming a pregnancy, focus on **Send**, and Offline the send refused with the draft kept.** Failed budget step: `**Confirmation**: yes (Peak-End Rule)` — measured no. The portal thread's **Send** puts the message in the thread and says nothing: no "sent", nothing about what happens next, and nothing announced to a screen reader. Walked at [#2172](https://github.com/markgoho/doula-cloud/issues/2172). Once the server has stored it, a status under the thread now says "Message sent to (Practice name). A reply will show here. Do not rely on messages for anything urgent.", the Notifications screen's words for ADR-0002's not-an-alarm fact; Send keeps focus, because the form stays open. With no signal the portal queues nothing (ADR-0059, position 4), so the send is refused with "We could not reach the service. Check your connection and try again.", the draft stays in the box, and nothing says sent. | [#2210](https://github.com/markgoho/doula-cloud/issues/2210) |
| HS-G11 | 8 | Both | **Closed 2026-11-01, walked ([#2264](https://github.com/markgoho/doula-cloud/issues/2264)). After a recorded live birth, **Your care** showed no due date at 320x640 or at 1280x800, and the Birth Plan card stayed.** After a live birth is recorded, **Your care** still reads "Your due date is Mar 10, 2027." as something ahead of her, and nothing she sees changes. #2003 settled the same page after a loss only. The outcome is staff-only, so what the portal says instead is a decision. Walked at [#2172](https://github.com/markgoho/doula-cloud/issues/2172). The records settled it: once any birth outcome is recorded, a live birth included, **Your care** shows no due date and says nothing in its place (`engagement.IsBabyStillExpected`, recorded in `GLOSSARY.md`'s Engagement entry). A past-tense date or a line about the birth would appear after a live birth and not after a loss, and so tell her the staff-only outcome (ADR-0015). The Birth Plan card stays, because ADR-0015 keeps the plan readable after a live birth. On a completed Engagement, what "What happens next" says is NH-G12's ([#2217](https://github.com/markgoho/doula-cloud/issues/2217)). | [#2211](https://github.com/markgoho/doula-cloud/issues/2211) |

Also hit here, filed on their owning maps: **RA-G1** and **PR-G7** (no email infrastructure, so her invite arrives as an unverifiable link in a text message), **MO-G3** (no due date and no Client detail — the portal shows her the created date instead), **MO-G4** (her Engagement is `intake` for its whole life), **MO-G6** (invite-before-signature ordering is implicit), **PR-G5** (no phone-first handoff of the Birth Plan from the Doula's side), **NH-G4** (the unconditional "Welcome to {practiceName}" heading), **NH-G6** (no Invoice surface in the portal — she never sees what she owes or what she has paid), and [#212](https://github.com/markgoho/doula-cloud/issues/212) (raw `engagement_status` and "Engagement" in portal copy).

## Open decisions

Not gaps, and not `journey-gap` issues. Model questions here are out of scope for this effort and are parked on [#224](https://github.com/markgoho/doula-cloud/issues/224).

- **Who authors a Birth Plan?** HS-G2 says she cannot. It does not say whether the fix is client-editable fields, a suggest-and-approve loop, or an acknowledgment-only signal. This is a product decision, not a missing button, and it interacts with the Plan Instance snapshot rule (ADR-0001).
