# HIPAA compliance documents

**Draft, not yet adopted. Drafted 2026-12-15** by an agent for [#3481](https://github.com/markgoho/doula-cloud/issues/3481), under the claims billing spec [#3461](https://github.com/markgoho/doula-cloud/issues/3461). The founder adopts them. Until a document's adoption line is filled in, it is a proposal and binds nobody.

These are the documents owed with claims billing since the 2026-12-06 comment on [#335](https://github.com/markgoho/doula-cloud/issues/335). They are prerequisites to the first real eligibility check. The role they rest on is decided in [`docs/research/hipaa-role-on-the-claims-route.md`](../research/hipaa-role-on-the-claims-route.md): DoulaCloud (Elephantine LLC) is a business associate of each Practice that is a covered entity, and Google Cloud and Stedi are its subcontractors.

| Document | What it answers | Rule |
| --- | --- | --- |
| [Risk analysis](risk-analysis.md) | What holds Client data, and what could go wrong with each | 45 CFR 164.308(a)(1)(ii)(A) and (B) |
| [Security policies and procedures](security-policies.md) | What Elephantine LLC does to keep it safe, and who is responsible | 45 CFR 164.308, 164.310, 164.312, 164.316 |
| [Breach procedure](breach-procedure.md) | What happens from the first sign of a problem to the notice a Practice receives | 45 CFR 164.308(a)(6), 164.410; Stedi BAA v2.1 |
| [Vendor check](vendor-check.md) | Every vendor that touches Client data, with its BAA status or why none is needed | 45 CFR 164.308(b), 164.502(e) |

## What the drafts found that the founder must decide

Each is repeated in the document it belongs to. None was decided by the drafter.

1. **Firebase Hosting carries every app request.** `firebase.json` rewrites `/api/**` to `doula-api` for the app and `doula-ops` for ops. Google's covered-products page (read 2026-12-15, last updated 2026-11-11) does not list Firebase Hosting. See the [risk analysis](risk-analysis.md), R-1.
2. **Cloud Storage for Firebase is not on that page either**, which contradicts `docs/research/identity-platform-tier-and-baa.md`. The default Firebase bucket `doula-cloud.firebasestorage.app` should hold nothing. See R-2.
3. **Stripe signs no BAA.** The design in ADR-0076 keeps PHI out of Stripe; the vendor check records that boundary and the one clause the Practice BAA must carry.
4. **GitHub.** The Feedback issue outbox and CI touch GitHub. No BAA is claimed or assumed; the vendor check records the content rule that keeps it outside the chain.
5. **Who is the security official.** The drafts name the founder for every role, because ADR-0049 makes DoulaCloud one person. A named backup is a founder decision.

## Review rhythm

The risk analysis is reviewed at least once a year, and again before any new system holds Client data and after any incident. The first scheduled review is 2027-12-15 (45 CFR 164.316(b)(2)(iii) asks that documentation be reviewed and updated as environment or operations change).

## Documentation retention

These documents and every record they create are kept for six years from the date created or last in effect (45 CFR 164.316(b)(2)(i)). They live in this repository, so git history is the version record.
