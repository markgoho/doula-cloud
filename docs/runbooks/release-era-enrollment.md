# Runbook: releasing a Practice's remittance (ERA) enrollment to its next clearinghouse

[Spec: Claims billing to New York Medicaid through the clearinghouse (#3461)](https://github.com/markgoho/doula-cloud/issues/3461) user story 88, built on [Exit path: enrollments in the archive and the remittance enrollment released (#3480)](https://github.com/markgoho/doula-cloud/issues/3480). It is the claims half of [ADR-0048](../adr/0048-nothing-holds-a-practice-here-but-the-next-family.md)'s commitment that a Practice leaves with everything she put in and nothing holds her here.

**When this applies.** A Practice that sent claims through DoulaCloud is moving its claims billing to another clearinghouse, or leaving DoulaCloud, and wants the 835 Electronic Remittance Advice (ERA) for its Medicaid claims delivered to the new place.

## Why this is a step and not a button

An ERA enrollment is exclusive to one clearinghouse. Stedi says so: "Electronic Remittance Advice (ERA) enrollment is exclusive to one clearinghouse" ([Transaction enrollment](https://www.stedi.com/docs/healthcare/transaction-enrollment)). A live ERA enrollment cannot be canceled, by the Practice, by DoulaCloud or by Stedi. "Stedi can't cancel enrollments in `PROVISIONING` or `LIVE` status", and "the only way to stop ERAs from coming to Stedi is to submit an enrollment through another clearinghouse" ([Transaction enrollment API](https://www.stedi.com/docs/healthcare/transaction-enrollment-api)). There is no cancel call in Stedi's enrollment API, and DoulaCloud builds none. So the release is the next clearinghouse's enrollment, and the move happens when the payer accepts it.

## What the Owner does

1. Download the Practice's archive with "Export your Practice's data". `payer_enrollment.csv` lists every Payer enrollment the Practice asked for, with its status and dates. `program_enrollment.csv` lists each doula's Program enrollments, and `staff.csv` carries each doula's Certification Statement date. The next clearinghouse and the payer ask for these facts.
2. Choose the next clearinghouse and ask it to enroll the Practice's billing NPI for ERA with the payer (for New York Medicaid, payer id `MCDNY` at Stedi; the new clearinghouse names its own). That enrollment is the release. Nothing has to be sent to DoulaCloud first.
3. Keep sending claims through the old route until the new enrollment is live, or accept that remittances for claims already sent arrive at the new place. Stedi: "Switching a provider to Stedi stops ERA delivery through the previous clearinghouse", and the same exclusivity holds in the other direction.

## What DoulaCloud does

1. Confirms from the Practice's `payer_enrollments` rows (remittance row, clearinghouse enrollment id) which Stedi enrollment is being replaced.
2. Does not cancel a live enrollment, because it cannot (above). The old enrollment ends at Stedi when the payer accepts the new clearinghouse's enrollment; DoulaCloud does not stop it earlier.
3. If the remittance enrollment is still pending, in `STEDI_ACTION_REQUIRED` or `PROVIDER_ACTION_REQUIRED`, asks Stedi support to cancel it ("contact Stedi support in Slack or Teams"; this is the only cancellation Stedi performs, and only from those two statuses). Stedi sets it to `CANCELED` and stops the process with the payer. The Practice's row follows through the enrollment webhook. A `DRAFT` has nothing to release.
4. Sends the Practice nothing it did not ask for ([ADR-0043](../adr/0043-a-date-is-a-trigger-only-when-someone-set-it.md)).

No new state change is introduced, so there is no new Activity entry. The Practice's remittance row stays in the archive as history.

## Sources

- https://www.stedi.com/docs/healthcare/transaction-enrollment (ERA exclusivity, switching, cancel only from the two action-required statuses), read 2026-12-15
- https://www.stedi.com/docs/healthcare/transaction-enrollment-api (no cancel for `PROVISIONING` or `LIVE`, only another clearinghouse stops ERAs, cancel through Stedi support), read 2026-12-15
