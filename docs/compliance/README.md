# HIPAA compliance documents

**Drafted 2026-12-15** by an agent for [#3481](https://github.com/markgoho/doula-cloud/issues/3481), under the claims billing spec [#3461](https://github.com/markgoho/doula-cloud/issues/3461). **Adopted by the founder on 2026-12-17** (each document's adoption line).

These are the documents owed with claims billing since the 2026-12-06 comment on [#335](https://github.com/markgoho/doula-cloud/issues/335). They are prerequisites to the first real eligibility check. The role they rest on is decided in [`docs/research/hipaa-role-on-the-claims-route.md`](../research/hipaa-role-on-the-claims-route.md): DoulaCloud (Elephantine LLC) is a business associate of each Practice that is a covered entity, and Google Cloud and Stedi are its subcontractors.

| Document | What it answers | Rule |
| --- | --- | --- |
| [Risk analysis](risk-analysis.md) | What holds Client data, and what could go wrong with each | 45 CFR 164.308(a)(1)(ii)(A) and (B) |
| [Security policies and procedures](security-policies.md) | What Elephantine LLC does to keep it safe, and who is responsible | 45 CFR 164.308, 164.310, 164.312, 164.316 |
| [Breach procedure](breach-procedure.md) | What happens from the first sign of a problem to the notice a Practice receives | 45 CFR 164.308(a)(6), 164.410; Stedi BAA v2.1 |
| [Log review](log-review.md) | What DoulaCloud writes to a log, how long it stays and who can read it | 45 CFR 164.308(a)(1)(ii)(A), 164.312(b) |
| [Vendor check](vendor-check.md) | Every vendor that touches Client data, with its BAA status or why none is needed | 45 CFR 164.308(b), 164.502(e) |

## Decisions recorded 2026-12-17

Each is repeated in the document it belongs to.

1. **Firebase Hosting carries every app and ops API request, and is not on Google's covered-products list** (re-read 2026-12-17, last updated 2026-12-10). Nothing is stored in Hosting; the request and response bodies cross it. Decided: move app and ops off Hosting onto Cloud Run or a load balancer behind `doula.cloud`, with the API same-origin; Hosting serves only the static marketing site. Amend ADR-0056. Done 2026-12-19 ([#3716](https://github.com/markgoho/doula-cloud/issues/3716)); the written question to Google decided alongside it was dropped that day, since no real PHI crossed Hosting before the move. See the [risk analysis](risk-analysis.md), R-1.
2. **Cloud Storage for Firebase is not on the list either**, and the repo's research saying it was is wrong (corrected in `docs/research/identity-platform-tier-and-baa.md`). The default bucket `doula-cloud.firebasestorage.app` exists live; nothing uses it. Decided: delete it after confirming it is empty. See R-2.
3. **Breach notice to a Practice is 30 calendar days**, as the Terms of 2027-01-01 promise (#3485); 10 calendar days is the internal target. See the [breach procedure](breach-procedure.md).
4. **No backup security official.** ADR-0049 makes the founder the only person; the away notice applies. Recorded in the [security policies](security-policies.md), P1.
5. **TOTP for every Staff member of a Practice that has sent an eligibility check or claim**, enforced on the server as a block with no Owner override. See P6 and R-6.
6. **Attachments recovery:** the existing 7-day soft-delete policy on `doula-cloud-attachments` (matching the backup window); a test restore is owed (#3718). See P10.
7. **Stripe signs no BAA.** ADR-0076 keeps PHI out of Stripe; the vendor check records the boundary and the clause in the Practice BAA.
8. **GitHub.** The Feedback issue outbox and CI touch GitHub; no BAA is claimed, and the content rule keeps it outside the chain.

## Review rhythm

The risk analysis is reviewed at least once a year, and again before any new system holds Client data and after any incident. The first scheduled review is 2027-12-15 (45 CFR 164.316(b)(2)(iii) asks that documentation be reviewed and updated as environment or operations change).

## Documentation retention

These documents and every record they create are kept for six years from the date created or last in effect (45 CFR 164.316(b)(2)(i)). They live in this repository, so git history is the version record.
