# Vendor check

**Drafted 2026-12-15. Decisions recorded 2026-12-17.**

**Adopted by:** Mark Goho for Elephantine LLC **on:** 2026-12-17

A check of every vendor that touches Client data other than Google Cloud, with its BAA status or why none is needed, as [#3481](https://github.com/markgoho/doula-cloud/issues/3481) asks. The rule is 45 CFR 164.308(b)(2) and 164.502(e)(1)(ii): a business associate may let a subcontractor handle ePHI only after "satisfactory assurances", in a written contract that meets 164.504(e). If a vendor is not handed ePHI, none is needed. This register is the record that says which is which.

**Method.** Vendors were found by reading `terraform/secrets.tf` (every credential DoulaCloud holds), `api/internal/` (every outbound client), `docs/environment.md`, `firebase.json`, and the ADRs below. Terms and BAAs are cited where a source in the repo or a page read on 2026-12-15 says them. Where a vendor's own terms were **not read** for this draft, the row says so; the founder reads them at adoption.

## Summary

| # | Vendor | Touches Client data? | BAA | Status |
| --- | --- | --- | --- | --- |
| V-1 | Stedi (clearinghouse) | Yes, in full | Required. Stedi BAA v2.1, accepted online by Elephantine LLC | **Not yet accepted.** Accepted at the production upgrade, before any real person's data |
| V-2 | Stripe (card payment, Connect) | No, by design | None offered; none needed if the rule holds | Rule enforced in design (ADR-0076); a Practice BAA clause is owed |
| V-3 | Google products outside the covered list: Firebase Hosting, Cloud Storage for Firebase | Hosting carries every API request | Google's BAA covers listed products only | **Decided 2026-12-17:** move app and ops off Hosting; delete the default Storage bucket. See R-1 and R-2 |
| V-4 | Mailgun (email) | A recipient address only, no content | None needed, by ADR-0012's content rule | In force while the rule holds |
| V-5 | Browser push services (Web Push) | A content-free alert | None needed | In force while ADR-0002's rule holds |
| V-6 | GitHub (Feedback issues, source, CI) | No ePHI by rule | None claimed | Content rule; verify |
| V-7 | OpenRouter and LegiScan | No | None | Public bill text only |
| V-8 | Squarespace (DNS), Buttondown (waitlist), Anthropic and other agent tools | No | None | See rows |
| V-9 | OpenRouter, Google, Cloudflare and Fireworks (the Q&A at `/ask`) | No, by design. A visitor could type a person's details | None | Off until the `qa` Flag is on |

The only agreement DoulaCloud must still sign for the claims route is V-1. Google Cloud's (accepted 2026-10-05 by Elephantine LLC, project `elephantine-baa`, #546) is not checked here.

## V-1. Stedi

- **Does:** translates JSON to X12 and back for eligibility (270/271), claims (837P), acknowledgments and remittance (835), and submits them to the payer. It is DoulaCloud's subcontractor and a health care clearinghouse (`docs/research/hipaa-role-on-the-claims-route.md`).
- **Data:** Client name, date of birth, address, member ID, claim content, remittance. All PHI.
- **BAA:** required. Stedi BAA v2.1, effective 2026-11-19, https://legal.stedi.com/legal/baa (read 2026-12-13 by the research file; **re-read it on the day of acceptance**). It takes effect when "Customer accepts it online", at the paid upgrade ("When you upgrade to a paid plan, you'll set up Multi-Factor Authentication (MFA) and agree to a Business Associate Agreement (BAA)", https://www.stedi.com/docs/healthcare/account-settings). One agreement covers every Practice ("applies to the extent Customer is acting as a Covered Entity or Business Associate"), so no Practice signs with Stedi (164.502(e)(1)(i), last sentence).
- **Terms that matter to DoulaCloud:** incident and breach reports within 5 business days (see the [breach procedure](breach-procedure.md)); return or destroy PHI at the end; Customer cure period of 30 days; Customer warrants it has obtained "any necessary authorizations, consents, and other permissions" and sends PHI "only through the Services or other communication methods Stedi has expressly approved" (so JSON only). The Practice BAA must permit subcontracting to Stedi, or that warranty cannot be given.
- **Before then:** Stedi's sandbox takes synthetic data only (account docs: free sandbox accounts are "limited to test mode"). A test with a real person's data is a breach of the plan.
- **Open:** Stedi's commercial terms for one account submitting for many unrelated tax IDs (#3372, question 5). Stedi's SOC 2 Type II and HITRUST r2 are claimed at https://trust.stedi.com/ and were not verified.
- **Owner action:** accept the BAA as Elephantine LLC at the production upgrade; record the date and the version here.

## V-2. Stripe

- **Does:** takes the card payment on the Practice's connected account (a direct charge), and the platform's own Credit purchases.
- **Data:** the Payment Intent carries an amount and a currency and nothing else; no name, email, description, Customer or metadata. The Client types card details into Stripe's own form (ADR-0076, section 2). The platform's Credit purchases carry a Practice id and a count (`docs/environment.md`, "No PHI reaches Stripe").
- **BAA status:** Stripe signs none. Its Services Agreement section 4.5: "User must not provide Protected Health Information to Stripe as part of Third Party Data" (`docs/research/stripe-invoice-line-item-phi-risk.md`), and Stripe Invoicing, Billing, Tax and Revenue Recognition terms bar PHI for Connected Accounts (ADR-0076, quoting Stripe Service Terms, last modified 2025-11-18).
- **Why none is needed:** card payment processing is a payment activity excepted from the business associate provisions by 42 U.S.C. 1320d-8 (HIPAA section 1179), 78 FR 5575 (ADR-0076, section 4; the research file read the statute as a summary only). The Practice BAA carries the processor clause so the Practice has agreed to it.
- **Residual:** Dashboard stays `full`, so an Owner can raise a Stripe invoice by hand. The Terms forbid it for a Practice that bills a payer (#3409), and the Connect webhook acts only on PaymentIntent and Refund events (ADR-0076 section 3). That is a contract control, not a technical one.
- **Owner action:** none, if the Terms of 2026-12-26 carry the clause (#3485 landed the BAA in the Terms). Before launch, confirm no Stripe field anywhere in the adapter takes free text (risk R-8).

## V-3. Google products outside Google's covered list

Google Cloud is out of this check, but its BAA covers only listed services, and two products in use are not on the list (https://docs.cloud.google.com/docs/security/compliance/hipaa, re-read 2026-12-17, "last updated 2026-12-10"):

- **Firebase Hosting.** Listed: Cloud Run, Cloud SQL, Cloud Storage, Identity Platform, Secret Manager, Cloud Tasks, Cloud Scheduler, Cloud Logging, Cloud Monitoring, Artifact Registry, Firestore, Cloud Build, Cloud KMS. Not listed: Firebase Hosting, Cloud Storage for Firebase, Firebase Authentication. The app and ops sites reach their API through a Hosting rewrite (`firebase.json`, `/api/**`), so ePHI crosses it. Nothing is stored in Hosting; the static bundles hold no ePHI. The research file's claim that "Cloud Storage for Firebase" is on the list is wrong; it is corrected in `identity-platform-tier-and-baa.md`.
- **Decided 2026-12-17** (risk R-1): move app and ops off Hosting onto Cloud Run or a load balancer behind `doula.cloud`, with the API same-origin; Hosting serves only the static marketing site. Built in [#3716](https://github.com/markgoho/doula-cloud/issues/3716) on Cloud Run behind an external Application Load Balancer; amend ADR-0056. The live cutover landed 2026-12-19, before any real Practice was a covered entity, and the two old Hosting sites are disabled. The written question to Google decided alongside the move was dropped that day: no real PHI crossed Hosting, so there is no period its answer would cover.
- **Cloud Storage for Firebase** (`doula-cloud.firebasestorage.app`, confirmed to exist live on 2026-12-17): nothing uses it and its rules deny all. Decided: delete the bucket after confirming it holds no objects (R-2).
- **Identity Platform** is listed ("Identity Platform", not "Firebase Authentication"); the project runs the upgraded tier, verified live in #165.
- **Every new Google service the build uses** is checked against the list before it touches ePHI (#3461, "PHI boundary").

## V-4. Mailgun (Sinch)

- **Does:** sends every Notification from `notifications@mg.doula.cloud`, and posts bounce and complaint webhooks to `doula-api` (`api/internal/mail/mailgun.go`, `api/internal/mailsuppress`).
- **Data:** a recipient email address and a message with no Client name, Practice name or detail (ADR-0009, ADR-0012). Mailgun holds logs and message retention for its plan.
- **BAA:** none signed. ADR-0012 decided none is needed for v1 because no Notification names a Practice, which removes the address-plus-named-Practice pairing that would be PHI. The finding it rests on (the research branch `research/mailgun-baa-posture`) was not available to this draft.
- **Conditions that make it true:** no Notification of either voice names a Practice or a Client in `From`, subject or body; no tracking (ADR-0030); address-keyed suppression (ADR-0029). The Invoice, Superbill and Contract notices (#3427, #3395, #2951) are Practice-voice emails; they must hold to the same rule. **Confirm their copy and `From` against ADR-0009 before launch** (risk R-8).
- **Residual:** opportunistic TLS. A recipient address alone is not enough to reveal care, but an address in a list of DoulaCloud's recipients is, in a breach of Mailgun, a list of people DoulaCloud writes to. Accepted in ADR-0012.
- **Reopen:** if any email ever names a Practice or carries content, ADR-0012's analysis reapplies and a BAA with Mailgun (its terms need prior written consent and a qualifying plan, not confirmed first-party) or a different sender is required.
- **Sinch** HIPAA validation is scoped to voice, fax and UCaaS, not email (ADR-0012); do not cite it.

## V-5. Push services (Web Push)

- **Does:** the browser's own push endpoint (a Google, Mozilla, Apple or Microsoft server, whichever the browser chose) delivers a VAPID-signed alert to the device (`api/internal/push`, `api/internal/pushsub`).
- **Data:** a content-free payload that wakes the service worker, which fetches content from `doula-api` (ADR-0002, ADR-0009). The subscription endpoint URL is a per-device identifier DoulaCloud stores in S1.
- **BAA:** none exists or is available for these; none needed because no ePHI is sent. The payload is the control.
- **Owner action:** a test that the payload for any Message or notice contains no Client name, Practice name or message text (risk R-8).

## V-6. GitHub

- **Does:** hosts the (private) repository, runs CI (Actions on our own runners, ADR-0064), and receives Feedback issues from the BFF through `GITHUB_FEEDBACK_TOKEN` (`api/internal/feedback`) and a `GITHUB_DISPATCH_TOKEN` for workflow dispatch.
- **Data:** a Feedback issue carries only the facts #1501 names as safe, "never the free text" (`docs/environment.md`); an erased Client's issue is labeled and closed (#1525). Tickets and PRs must hold no real person's data (security policies, P9).
- **BAA:** none claimed. GitHub's own BAA availability was not researched for this draft. If ePHI would ever have to sit in a ticket or on a runner, this row changes before it does.
- **Owner action:** confirm the Feedback issue body against #1501's list and confirm CI holds no ePHI.

## V-7. OpenRouter and LegiScan

- **Does:** a script run by hand reads public bill text from LegiScan and has OpenRouter summarize it (`scripts/legislationSummaries.ts`, #3304; `docs/environment.md`).
- **Data:** public legislation only. No Client or Practice data.
- **BAA:** none, none needed.
- **Condition:** the script never reads from S1. Nothing in the repo suggests it does.

## V-8. Others

- **Squarespace** (DNS for `doula.cloud` and `mg.doula.cloud`): DNS records only. No data. None needed.
- **Buttondown** (pre-launch waitlist, ADR-0014): email addresses and first names of doulas who asked to hear about DoulaCloud. They are prospective customers, not Clients of a Practice. None needed. It is not part of the product after January 2027.
- **Anthropic and other agent tools** (the founder's agents): agents work on the repository and a synthetic local stack. From production they are given what the connector in ops answers: Practice names and account facts, with no Client and no ePHI (ADR-0062, amendment of 2026-12-24). They can also read the founder's mailbox, which `hello@doula.cloud` reaches, so they can see the name, address and words of a person who writes there. The founder does not point an agent at a Client's record, or at a message about a Client's care. Any other agent action on production runs through the founder's session (security policies, P5). An agent transcript that holds a Client's record is an incident. If an agent were ever to read production ePHI, a BAA with that provider would be required first. None is claimed.
- **The makers of an AI assistant a Practice connects**, Anthropic (Claude) and OpenAI (ChatGPT) ([#4636](https://github.com/markgoho/doula-cloud/issues/4636), ADR-0086): the Practice's vendor and not DoulaCloud's, since an Owner or Admin connects their own account. What goes there is a written list of lookups about the Practice, held to nothing about one Client by a test, so no ePHI and no BAA. The wording of the Contract terms and the plan questions goes as the Practice typed it, and the page that connects one says so. An assistant that reads a Client's record is a separate decision and needs a BAA first.
- **Red Sift** (DMARC reports): declined to avoid a third-party data share (`docs/environment.md`, "Mailgun").
- **Claim.MD** (named fallback clearinghouse): not built (#3461, Out of Scope). If it is ever used, it joins this register and needs its own BAA before any real data.

## V-9. OpenRouter and the Q&A's models

Added 2026-12-25 ([#4583](https://github.com/markgoho/doula-cloud/issues/4583), [ADR-0085](../adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)). Not the same path as V-7: another key, another caller, and a visitor's words.

- **Does:** `doula-api` sends each question a visitor asks at `doula.cloud/ask` to OpenRouter, which passes it to Google (to sort it) and to Cloudflare, or Fireworks as the backup (to answer it) (`api/internal/question/openrouter.go`).
- **Data:** the question, up to three the visitor asked before it with their answers, and DoulaCloud's published pages. No name, email address or IP address is sent with it, and nothing from a Practice's records: the package never reads them. Email addresses, phone numbers and long numbers are taken out before a question is sent or kept. A name, or a birth described in words, is not found and does go.
- **Terms relied on:** each request names its hosts and asks for zero retention and no data collection (`zdr: true`, `data_collection: "deny"`), so OpenRouter refuses it when no named host agrees.
- **BAA:** none. A visitor is deciding whether to sign up and is not a Practice's Client. The page asks people to leave out names and health details.
- **Condition:** the Q&A stays outside the app. If it were ever shown to a signed-in person, or read a Practice's records, this row changes before it does.

## Review

This register is reviewed with the risk analysis each year, and whenever a vendor is added, a vendor's terms change, or a new outbound client is written in `api/internal/`. Each new vendor gets a row before its first call.
