# Practice deletion is a thirty-day window, then the erasure cascade

A Practice Owner who signs up, evaluates, and decides against DoulaCloud has no way to remove the Practice. [ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md) already answered this shape once, for a Client asking her Practice. This is the same shape one level up: a Practice asking DoulaCloud. It is a template, not an answer, because a Practice carries something a Client does not — DoulaCloud's own business records about the Practice, not only the Practice's records about other people.

Decided on [#871](https://github.com/markgoho/doula-cloud/issues/871), split from [#288](https://github.com/markgoho/doula-cloud/issues/288). GDPR and every non-US jurisdiction are out of scope, the same carve-out ADR-0027 makes.

## Deletion redacts the `practices` row; it does not scrub it

`practices` keeps its id forever, and nothing under it dangles. Unlike a Client's row, the Practice's own fields — name, address, Stripe Connect ids — are not nulled. A Practice is a business entity, not a natural person: there is no privacy-law reason to scrub what it is, only an obligation to stop what it can do. Deletion locks the row and hides it from every live session; it does not touch its content.

Vocabulary follows ADR-0027's own split: **Deletion** is this ticket's act, on a Practice. **Erasure** stays what happens to a Client, whether an Owner runs it by hand on one Client or a Practice's own deletion cascades it across every Client still on file. The two are related, never the same word for the same thing.

## A thirty-day restore window, where erasure has none

Client erasure is immediate and irreversible. Practice deletion is not, because it can cut off other people's access — Staff, Clients — not only the Owner's own. Initiating deletion starts a 30-day countdown rather than running the act on the spot.

**During the window, the Practice is fully locked.** No Staff or Client request succeeds against it — `staffauth.Middleware` and `clientauth.Middleware` both refuse before any handler runs — except two exemptions. `GET`/`DELETE /api/practices/{practiceId}/deletion` (read the window, or restore it) stay Owner-only, same as every other Owner-only gate; not the Owner who started it specifically, since restoring is seat-based. `GET /api/practices/{practiceId}/session` is open to every role, Owner or not: it now carries a `pendingDeletion` flag, and the app's `practices/[practiceId]/+layout.ts` reads it on every navigation to route an Owner to the restore screen and everyone else to that same screen's own locked notice, rather than every other route under the Practice refusing her one 403 at a time. It answers "who am I here," nothing scoped to the Practice's own data — the lockout on every other route is unchanged. Export ([#288](https://github.com/markgoho/doula-cloud/issues/288)) comes before deletion, and since [#1462](https://github.com/markgoho/doula-cloud/issues/1462) the initiation enforces it: see the 2026-12-25 amendment.

A reminder mails every current Owner 7 days before the deadline. Finalization runs automatically at day 30, with no second confirmation — the Owner already confirmed once, at initiation, through the same block-over-warn `ConfirmDialog` every other destructive action in this app uses.

## Finalization cascades every Client's own erasure, and forfeits the balance

At day 30, three things happen in one transaction:

1. Since the 2026-12-22 note on held records below, every hold an earlier Erasure left open is finished first. Then every Client still on file (an Owner may already have erased one by hand before initiating deletion — the lockout below refuses every Client route, `client.EraseHandler` included, for the whole window after) is erased through the exact path a single Owner-run erasure uses — `client.Erase`, ADR-0027's redact-in-place, key-shredding, Stripe-Customer-deletion act, run once per Client with `activity.SystemActor()` rather than the Staff actor a live request would carry.
2. Any unspent Credit balance is **forfeited, not refunded** — written as `credit_ledger` rows with `origin = 'forfeit'`, one per lot since the 2026-11-10 amendment below, so the ledger still sums to zero and the act carries its own who-and-when the way every other origin does. Forfeiture happens only here, at finalization, never at initiation: nothing irreversible touches the ledger while the window is still open.
3. `practices.deleted_at` is stamped, and one `activity` row records the finalization — subject the Practice, actor DoulaCloud (ADR-0022's third actor kind, "nobody asking").

Client erasure already refuses while any of that Client's invoices is `draft` or `open`. Rather than let finalization discover that 30 days late with no Owner left to act on it, initiation itself refuses up front if any Client under the Practice carries an unsettled invoice — one whole-Practice precheck, not fifty per-Client ones.

## What survives finalization, table by table

Decision 2 asked for the same enumeration ADR-0027 gives for a Client, one level up. Every table named below is scoped to the Practice, either directly (`practice_id`) or by resolving through an Engagement or Invoice that is; what changes about each at finalization follows.

**Redacted, through the exact cascade ADR-0027 already runs per Client.** `clients`' identifying columns (`given_name` to a placeholder, `family_name`/`preferred_name`/`email`/`phone`/the five address columns/`date_of_birth` to `NULL`, `field_values` to `{}`), `contracts.merge_field_values` to `{}` on every Contract of hers, her `client_data_keys` row deleted (shredding her sealed `activity` diffs), her `portal_accounts` row and `sessions` deleted outright, and her Stripe Customer(s) deleted immediately with a Redaction Job scheduled 90 days out. `client_stripe_customers`'s own mapping rows are not scrubbed by any of this -- the same stated limitation ADR-0027 already carries for a single Client's own erasure, unchanged by running every Client's erasure through the same cascade rather than by hand.

For a Practice whose Owner accepted the business associate agreement, the amendment of 2026-12-25 on #4696 replaces this paragraph.

**Kept, but locked for the 30-day window and every day after (finalization does not touch these; only the cascade above and `practices.deleted_at` itself do).** `engagements`, `visits`, `messages`, `contracts`, `invoices`, `payments`, `plan_templates`/`plan_instances`, and `practice_websites` -- every one of them still resolves by id and still holds exactly what it held. The lock itself lives on `practice_memberships`, not on `staff`: a Staff member who also belongs to another Practice keeps signing in there without incident, since `staffauth.Middleware` scopes its refusal to the one Practice pending deletion, not to the person.

## What DoulaCloud keeps regardless

The Credit ledger, the Stripe Connect account and its payouts, and `stripe_webhook_events` are DoulaCloud's own business records, not the Practice's to delete out from under. Deletion does not touch the Practice's connected Stripe account at all — it is the Practice's own, on its own Stripe login. A Practice cannot delete its way out of DoulaCloud's ledger, and the confirmation says so before an Owner commits to the act.

`activity` is the same outcome for a different reason: append-only, `GRANT SELECT, INSERT` only, and the record `CLAUDE.md`'s audit expectation exists to keep. Every `*_outbox` table — `client_erasure_outbox`, `practice_deletion_outbox` itself, and the rest — is kept regardless too, for a third reason again: none of them is scoped to a live session at all, so deletion has no mechanism that could reach them even if it wanted to.

## Canceling a queued job by rechecking live state, not by canceling it

Client erasure's outbox (`client_erasure_outbox`, ADR-0027) carries no cancel mechanism and no `DELETE` grant — a design accepted there because erasure itself is immediate and irreversible; nothing queued against it is ever meant to be taken back. Practice deletion's own outbox (`practice_deletion_outbox`) inherits that same shape for the same reason (Postgres's row locking gives no clean way to guarantee a cancel lands before a concurrent claim does), but now genuinely needs to be undoable: a restore during the 30-day window must stop the day-30 finalization and the day-23 reminder that were already enqueued at initiation.

The mechanism is the "skip-at-send recheck" `offer/outbox.go` already uses for a withdrawn Offer: each worker rechecks the Practice's live `deletion_requested_at`/`deleted_at` at send time, immediately before acting, and a row whose Practice is no longer pending is marked sent having done nothing. Restoring never touches the outbox table at all — it only clears the three columns on `practices` the recheck reads.

## Why two durable columns on `practices` rather than a queue-only fact

`deletion_finalize_at` on `practices` is the durable "restore closes on this date" fact; `practice_deletion_outbox`'s own `next_attempt_at` is the separately mutable retry clock a failed send's backoff schedule can move. This is the same split migration `00065` drew between `client_erasure_outbox.redactable_after` and `next_attempt_at` for exactly the same reason: a retry backoff must never quietly move a deadline an Owner has already been shown.

## Amendment, 2026-09-21: a billed Engagement holds its claim-carried fields through Erasure, and Deletion waits on a complete export ([#1094](https://github.com/markgoho/doula-cloud/issues/1094))

New York Medicaid's own enrollment agreement — 18 NYCRR §504.3(a) and §517.3(b)(1), and the ETIN Certification Statement every enrolled doula signs and renews annually — obliges her to keep the records a submitted claim relied on for six years from the date of payment, longer under a Managed Care plan's own contract, and longer still for a minor. Erasure ([ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md)) and this ADR's own finalization cascade both destroy exactly those records, on a Client's word or a Practice's. Full research and both founder decisions are on [#1094](https://github.com/markgoho/doula-cloud/issues/1094); this amendment records the shape they settle on.

### Erasure holds the claim-carried fields; it never refuses

Erasure still runs the moment a Client asks, and still destroys everything it destroys today — every free-text field, the Stripe Customer, the sealed `activity` key. What changes is narrow: on an Engagement with a submitted Medicaid claim, the handful of identifying fields that claim carried are held rather than redacted, marked as held rather than silently kept, until the retention period tied to that claim's payer ends. The rejected alternative — refusing Erasure outright while any claim is unexpired — tells a Client "no" for six to ten years and holds her Practice's own non-billed data about her for no reason any regulation asks; it is recorded below.

**The trigger is a submitted claim on the Engagement's own Visit, not the Practice's Medicaid enrollment.** A Practice enrolled with Medicaid that never billed for a given Client's care owes nothing extra for her record; the fact that gates the hold sits on the Engagement, by way of its Visits, never on the Practice. `GLOSSARY.md`'s **Erasure** entry states this.

**What is retained, concretely, and what is not, on a billed Engagement:**

| Survives Erasure, held, only where a claim was submitted | Destroyed exactly as ADR-0027 already runs it |
| --- | --- |
| `clients.given_name`, `family_name`, `preferred_name` | `clients.email`, `phone` |
| `clients.date_of_birth` | `clients.field_values` (the Practice-defined layer) |
| The five `clients` address columns | `contracts.merge_field_values` |
| The Medicaid member ID — no column exists yet; lands with [#335](https://github.com/markgoho/doula-cloud/issues/335) | Her sealed `activity` diffs, via key shredding — audit metadata about edits, not a claim-supporting record |
| The practitioner's written recommendation — no entity holds it yet; lands with [#335](https://github.com/markgoho/doula-cloud/issues/335) | Her Stripe Customer(s), deleted immediately, redacted 90 days out |
| | Every free-text field — a Message, a signed Contract's prose, a Plan Instance answer, a Visit's notes |

A Client with no billed Engagement is unaffected: Erasure runs exactly as the rest of this ADR and ADR-0027 already describe it.

**Where the held fields live ([#3479](https://github.com/markgoho/doula-cloud/issues/3479)).** The `clients` row is redacted exactly as before, so no list, search or portal reader ever sees an erased Client's name, and the Practice's archive shows it only in the file of held records described below. The held name, date of birth and address are copied into `client_erasure_holds` before the redaction, one row per Client, readable by a person only through the Owner's held-records read and the Owner's archive. DoulaCloud itself also reads them to put a held Claim to its payer again, as the next paragraph says. The member ID and sex stay on the Payer period a submitted claim line names. The recommendation relied on is recorded on the frozen claim version, and frozen versions are never touched by Erasure. Sealed Activity diffs are still shredded with the key; the held values do not depend on them. Since 2026-12-23 one more value is held ([#4072](https://github.com/markgoho/doula-cloud/issues/4072)): the payer's own spelling of the name and date of birth, where an Eligibility check had given one and the Claim was filed with it. It stays on that check (`eligibility_checks.reported_*`), and so does the spelling of no other check; the raw response is always emptied. Finishing the Erasure empties the held row, the member ID and the spelling, and records who and when. A submitted claim is a frozen version whose send the clearinghouse took or still has queued, or one the Practice mailed on paper. A version the payer answered before any of those was recorded is submitted too, and its hold has no end until the mailing or the send is recorded ([#4381](https://github.com/markgoho/doula-cloud/issues/4381)). A send DoulaCloud gave up on is submitted once the payer answers it, on the day DoulaCloud gave up ([#4439](https://github.com/markgoho/doula-cloud/issues/4439)). A mailed one was sent on the day it was mailed, whenever that was recorded ([#4232](https://github.com/markgoho/doula-cloud/issues/4232)).

**A held Claim can still be put to its payer ([#3908](https://github.com/markgoho/doula-cloud/issues/3908)).** While a hold is open, a Claim it covers can have its status checked, be filed again after the payer returned it, be corrected, and be withdrawn. A submission queued before the Erasure is sent. Each goes with the held name, date of birth, address, member ID and sex, never with the redacted row. The name and date of birth are the ones the Claim last went with before the Erasure: the payer's spelling where it had given one by then, otherwise the held Client record's ([#4072](https://github.com/markgoho/doula-cloud/issues/4072)). A payer looks a Claim up by them, so a different spelling can find nothing. The Practice still has to answer for the money: Medicaid's overpayment rule, 42 USC 1320a-7k(d), requires a provider to "report and return the overpayment", and a withdrawal or a correction is how a Claim is put right. A Claim with nothing held is closed: a draft no payer has seen, a Claim the clearinghouse refused, and any Claim once its hold is finished. Each act on one is refused, and a submission still queued is stopped and recorded. No new Claim is drafted for an erased Client, and eligibility is not checked again, because either would tell a payer something new about a person who asked to be erased. The Activity entry for each act is written in the clear, since the Client's key is gone. It holds who, when and the ids of the records, and says whether held values were used. It leaves out any text that could name the Client, including the reason typed for a withdrawal.

**Returned claim files follow the hold ([#3491](https://github.com/markgoho/doula-cloud/issues/3491)).** A payer's acknowledgment, remittance and status answer are kept twice: as received (`claim_files.raw`), which can carry the Client's name and member ID, and as what DoulaCloud read from it (`contents`), which holds claim numbers, codes, amounts and the payer's messages. The file as received is what is erased, with the messages as the next paragraph says. It goes at once when an Erasure holds nothing for the Claim it answers, when an Owner finishes an Erasure that held fields, and for the whole Practice when a Deletion is finalized. No timer erases it. `raw_erased_at` says when, and the Activity entry of the act says who and how many. A file that arrives after its Client was erased with nothing held is emptied on arrival, and the payer's answer still applies to the Claim. A remittance can name several Clients: erasing one empties the file as received for all of them, and what the payer answered about the others stays in `contents` and `claim_payments`. That is the rule #3475 already set for a file that names another Practice's Claims. The Practice's archive carries every returned file still kept as received, a held one included.

**What a payer writes about a Claim follows the hold too (2026-12-23, [#4073](https://github.com/markgoho/doula-cloud/issues/4073)).** A payer or the clearinghouse can repeat a name or a member ID in its own words: why it refused a Claim (`claim_submissions.problems`), the messages of an acknowledgment, the words of a status answer, the description beside an adjustment, and the same words in `claim_files.contents`. What a Staff member typed about a call with the payer, who was spoken to and the call reference, and why a paper remittance says the payer denied a Claim (`claim_payer_answers`), are treated the same. The payer's name for the plan on an Eligibility check (`eligibility_checks.plan_name`) is its own words too, and every Erasure empties it, because the plan DoulaCloud matched it to stays. The rest stay while a hold covers the Claim, because a Practice needs them to put the Claim right. They are kept in the clear, since the Client's key is gone by then. They are emptied at once when an Erasure holds nothing for the Claim, when a hold is finished, when a Deletion is finalized, and on arrival when nothing covers the Claim any more. A Claim that was queued at the Erasure and then refused was never submitted, so nothing covers it. The codes, amounts and claim numbers stay, and the Claim still says where it stands. In a remittance that names several Clients, only the words about the erased Client's Claims go. `claim_submissions.last_error` holds none of this: the clearinghouse adapter writes every error from its own sentences, with at most the names of the fields that were refused, and never what a field held or the clearinghouse's own words. The replies kept for a repeated request (`idempotency_keys`) can hold the same words, so finishing a hold deletes them as an Erasure does.

**The archive carries what is held, and a finalized Deletion destroys it (2026-12-22, [#3907](https://github.com/markgoho/doula-cloud/issues/3907)).** This ADR said both that a held field is exported before a Deletion destroys it and that no export ever shows one. The first is the rule. The archive has one file for held records, `held_claim_record.csv`. For each erased Client whose hold is open it gives the held name, date of birth, address, member ID and sex, and says why they are kept. The returned claim files the hold covers are in `claim-files/` with the others. No other file of the archive shows a held value: `payer_period.csv` leaves an erased Client's member ID and sex empty, and `eligibility_check.csv` the payer's spelling. The provider has to keep these records for six years (18 NYCRR 517.3(b)(1)), and the Owner can already read them one Client at a time, so a Practice that leaves has to be able to take them. The download is recorded as `practice_data_exported`, which names the files. When a Deletion is finalized, every hold of that Practice still open is finished, whatever its end: the held row, the member ID, the sex and the returned files are emptied. DoulaCloud is the actor, so `finished_by` is empty and the Client's `erasure_finished` entry names DoulaCloud. The finalized entry counts the Clients and the files. The founder was asked on 2026-12-22, with this as the recommendation, and did not object.

### The clock: carried as payer data, not a constant

**Amended 2026-12-22 ([#3919](https://github.com/markgoho/doula-cloud/issues/3919)): the clock starts on the latest of the days the payer's record names, not on payment alone.** For New York fee-for-service those are the last date of service, the last day the Claim was sent, and the date of payment. 18 NYCRR 517.3(b)(1) counts "from the date the care, services or supplies were furnished or billed, whichever is later", and eMedNY's General Policy counts "six years following the date of payment". Payment is not always the last of the three: a Claim can be sent again after it is paid, and a Claim no payer accepts is never paid. Each starting day and its source are data in the rates file. A Claim withdrawn or reversed was still submitted, so it holds too. The end is computed on every read, so a later send or payment moves it until an Owner finishes. A finished Erasure stays finished. The paragraph below is the original decision.

The retention clock starts on the date of payment — the latest of the three start events the statutes and the ETIN Certification Statement each use (date furnished, date furnished-or-billed, date of payment), so designing to payment satisfies all three. Its duration is not a constant: New York DOH's own Doula Manual Policy Guidelines make it per payer contract — six years from payment for fee-for-service, up to ten years from date of service under a Managed Care plan's own contract, and ten years or three years past majority for a minor member, whichever is later ([`docs/research/ny-medicaid-claims-route.md`](../research/ny-medicaid-claims-route.md)). The period is therefore data carried on the payer relationship a claim was billed against, seeded with New York fee-for-service's six years, never hard-coded — the same relationship [#335](https://github.com/markgoho/doula-cloud/issues/335)'s claims-submission design already has to give an Engagement a payer.

**At expiry, the product stops refusing to finish erasing the held fields; it does not destroy them itself.** 18 NYCRR §517.3(c) tolls the six-year period the day the state gives notice of an audit, and §517.3(b)(2) drops it entirely where fraud may be involved — a clock the software ran to completion and acted on unattended could destroy evidence during an open audit. What expiry changes is permission: before it, finishing the redaction the held fields were spared from is refused; after it, an Owner may run it, the same way she runs any other Erasure, and nothing runs it for her.

### The copy she reads

Where a field is held, this is the fixed wording Erasure's confirmation and record both carry, in full:

> Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file until at least {date}. That date gets later if a claim is sent again or paid after today. Once it has passed, your doula can finish deleting them too.

Where the end is not known yet, because the payer has not finished with a claim:

> Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file for a period set by law. It counts from the last visit on a claim, the last day the claim was sent, or the day it was paid, whichever is latest. Once it has passed, your doula can finish deleting them too.

Where nothing is held, today's copy is unchanged. `{date}` resolves from the retention period on the payer relationship the claim was billed against.

**Reworded 2026-12-23 on [#4006](https://github.com/markgoho/doula-cloud/issues/4006).** The first wording said "until {date}", and the open form said the period "counts from the day the claim is paid". Since [#3919](https://github.com/markgoho/doula-cloud/issues/3919) the period counts from the latest of the last date of service, the last day the claim was sent, and the date of payment, so a claim sent again or paid after the Erasure moves the end later. The day is now given as the earliest it can be, with what moves it. The list of what is kept now includes the claim records, which the first wording left out. No second message is sent when the day moves: the Client asked to be erased.

**Amended 2026-12-23 on [#4195](https://github.com/markgoho/doula-cloud/issues/4195): the Practice gives the Client these words, and DoulaCloud sends nothing.** A Client asks the Practice for an Erasure and never the product (GLOSSARY.md, Erasure), and the Erasure destroys the address a mail would go to. So the Owner who runs the Erasure reads the words the moment it is done, on the Client's record under "Held records", beside the email address and phone number the page read before the Erasure. The email link opens the Owner's own mail program with the words in it. Those two details are in the page's memory only, and are gone when the Owner leaves it.

The words are stored on the hold as they stood at the Erasure (`client_erasure_holds.client_notice`), because they say "today" and no second message is sent. The day the hold ends is still worked out on every read and shown on its own. An Owner reads the same words on the record for as long as the records are held.

The Erasure's own entry in Activity no longer carries the words, which said a Client had been told when nobody had told them. An Owner records having told the Client, once, and that writes who, when and the words given (`erasure_notice_given`), in the clear because the Client's key is gone. An Erasure that keeps nothing has none of this.

### The interaction with #830: unchanged, because nothing about the login moves

A held field lives on the `clients` row — the same row ADR-0027's own cascade already redacts everything else on. [#830](https://github.com/markgoho/doula-cloud/issues/830)'s rule governs `portal_accounts` and the sessions attached to the login, and it already says the deletion cascade "retains no record of care and restores nothing." Holding a claim-carried field does not touch that: the login is unlinked and, where nothing else reaches it, deleted, exactly as #830 already runs it, whether or not the Client whose Erasure ran has a held field behind her. A retained clinical record at one Practice never resurrects a login the Client removed.

### Deletion refuses to start until a complete export exists

Export was previously this ADR's own "stated prerequisite in product terms, not a code dependency" — a Practice could take its data out first, but nothing enforced that it happened before deletion started. It becomes a precheck: initiation refuses, the same way the unsettled-invoice precheck above already does, until the Owner has downloaded a complete export of the Practice's data. With that met, finalization runs exactly as this ADR describes today — every Client on file erased through the same cascade, the balance forfeited, the row locked. Deletion does not gain a retained-records tier that outlives a departed Practice: a Client's claim-carried fields, wherever they were being held under an unexpired retention period, are exported to the Practice along with the rest of her record and then destroyed at finalization the same as everything else the cascade already destroys — the six-to-ten-year obligation moves to whoever signed the ETIN Certification Statement for it, not to DoulaCloud. This is the return path 45 CFR §164.504(e)(2)(ii)(J) names for a business associate at termination, and it is feasible here specifically because export exists.

## Amendment, 2026-11-10: the forfeit is written lot by lot

Point 2 above wrote the forfeit as one `credit_ledger` row for the whole balance, naming no lot. That took the balance to zero and left every lot reading as unspent, so a refund or a consumption after finalization could still draw on a lot and take the balance below zero. The forfeit is now one `forfeit` row per lot that still holds Credits, each naming its lot through `drawn_lot_id` and taking exactly what that lot holds, all at the finalization's own instant (`billing.Forfeit`, migration 00176). The ledger still sums to zero for a fully forfeited Practice, and the act still carries its own who and when. What changes is that every Credit that leaves the ledger now names the lot it left, so the sum of what a Practice's lots hold is its balance, and the database refuses any draw that would take a lot below zero.

## Amendment, 2026-12-23: enrollment tasks and their PDFs are kept ([#4396](https://github.com/markgoho/doula-cloud/issues/4396))

A Practice's payer enrollments (`payer_enrollments`), the tasks the clearinghouse set for them (`payer_enrollment_tasks`) and the signed PDF a Staff member uploaded for a task came after the table list above, which does not name them. They are kept at finalization, locked with the rest of the Practice.

This follows from what is already decided here. Finalization does only what this record lists: it erases each Client, finishes each hold, empties the returned claim files, deletes the requests that were never added, forfeits the balance and stamps the row. A Practice's own fields are not touched, because it is a business and not a person. An enrollment is the Practice's own record with a payer. It names no Client, and no Erasure reaches it. A file goes where its row goes: a Signed PDF and a Message attachment stay because `contracts` and `messages` do, so an enrollment task's PDF stays because its task does.

The scheduled sweep of stored files leaves a PDF that a task names. `TestSweep_AfterAnErasureOrAFinalDeletionOnlyNamedObjectsStay` in `api/internal/storedobject` checks after a finalization that the task still names its PDF and that the PDF is still stored.

## Amendment, 2026-12-25: what counts as a complete export, and one question ([#1462](https://github.com/markgoho/doula-cloud/issues/1462), [#1401](https://github.com/markgoho/doula-cloud/issues/1401))

**An export counts until something it would hold changes.** An Owner's initiation is refused with `EXPORT_REQUIRED` unless the Practice's latest `practice_data_exported` Activity row is newer than every change since (`export.ReadLatest`). A change is any later Activity row, except the ones that record a look or a refusal and leave every record as it was: another export, a downloaded receipt or Superbill, a second-factor refusal, sessions ended, and Deletion's own request and restore. Four exported records write no Activity row and are asked directly: Messages, the Credit ledger, requests to start work, and work states. A fixed window, such as "within a day", was rejected: a Message sent an hour after the download would be lost to the Practice.

The row is written before the files are sent, so it proves that the archive was made, not that the last byte arrived. A download that is cut short fails in the browser, where the Owner sees it.

**Unsettled Invoices are asked about first.** Settling or voiding one changes what the archive holds, so an Owner told to download first would have to do it twice.

**The trail names the export.** The `practice_deletion_requested` row carries `exportActivityId`, the row that let the Deletion start. A refusal writes nothing, because nothing changed.

**One optional question.** The screen asks "What are you moving to?" ([ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md)). The answer is kept in `practices.deletion_moving_to`, survives finalization, and is cleared by a restore with the request's other facts. No route returns it and the archive leaves it out; the founder reads it by hand. The Activity row says only that an answer was given (`movingToGiven`).

A Deletion that a Platform operator starts on a Practice that is for testing asks for neither.

## Amendment, 2026-12-25: a covered Practice's records of care are erased too ([#4696](https://github.com/markgoho/doula-cloud/issues/4696))

HIPAA has a business associate return or destroy all protected health information when the agreement ends, "if feasible" (45 CFR 164.504(e)(2)(ii)(J)). Erasing rows DoulaCloud holds is feasible, so for a covered Practice the "Kept, but locked" paragraph above no longer applies. The export is the return; this is the destruction.

**One rule says which Practice is covered.** `claimsagreement.Covered`: an Owner has accepted the business associate agreement in DoulaCloud, at any version, whatever was withdrawn since. The gate on eligibility checks and claims asks for the same acceptance at the current version, so no Practice sends either without being covered. A Practice that is covered only by what it does elsewhere has told DoulaCloud nothing; its records stay as they do for everyone else, and the Terms keep the agreement's protections on them.

Finalization calls `erase_records_of_care()` after the cascade over every Client and hold. It is a database function because the app's own role may not delete most of these rows, and it refuses unless the Practice is pending deletion.

| What | At a covered Practice's finalization | Why |
|---|---|---|
| Visits, Visit notes, hours, Visit requests, handoff notes, plans, Messages, Offers, on-call stretches and coverage gaps, requests for care, client drafts | Deleted | Records of care |
| Eligibility checks, claims, returned claim files, Superbills, recommendations, telehealth consents | Deleted | Records of care, and of its billing to a payer |
| Contracts | The words, the signer's name and IP address and the signed PDF are emptied. The amount, dates and status stay | The Invoices hang on them, and Invoices are money |
| Engagements | The due date, first due date, ending note, pregnancy end and babies are emptied and the outcome reads `unknown`. The row, kind, status and dates of the work stay | Each spent Credit names one |
| Invoices and Payments | The amounts, dates, status and references stay. The cascade already empties a Payment's note and reason | DoulaCloud's accounts and taxes |
| Clients, support people | The row stays with nothing in it that names the person, as the cascade leaves it | The rows above resolve through it |
| Activity | Who, what and when stay. The details are emptied on every entry about a Client, an Engagement or a request | The record of what was done, which names no Client |
| The record of who read a private detail | Stays for 6 years | 45 CFR 164.316(b)(2)(i) |
| Credits, the `practices` row, the acceptance of the agreement, the Practice's payer enrollments | Stay | DoulaCloud's own records, and the Practice's own. None names a Client |

Stored files need no step of their own. The scheduled sweep deletes a file that no row names, so the signed PDFs and Message files go with their rows.

**Emptying Activity is the one exception to [ADR-0022](0022-activity-is-one-append-only-table.md)'s append-only rule.** Most entries about a Client are sealed and become unreadable with the key, but an entry about an Engagement is written in the clear and can hold a due date or an outcome. Only this function can do it, and it leaves the entry, its actor and its time.

`practice_deletion_finalized` records `recordsOfCareErased`. The Delete Practice screen, the reminder email, the Terms and the Privacy Policy say which of the two a Practice gets. The counts of checks and claims in Ops fall for past months once such a Practice is gone, because the rows they count are gone.

`TestDataTables_ACoveredPracticesDeletionDoesWhatItDeclares` in `api/internal/client` holds every table to what `datamap.go` says of it here, so a new table has to choose.

## Considered and rejected

**Refusing Erasure outright while a Medicaid claim is unexpired ([#1094](https://github.com/markgoho/doula-cloud/issues/1094)).** Simpler to build and worse to read: a Client who asks is told "no" for six to ten years, and her Practice's own non-billed data about her stays too, which no regulation asks for. Holding only the claim-carried fields, and running everything else exactly as before, was chosen instead.

**DoulaCloud hosting a departed Practice's claim-carried records for the full retention period ([#1094](https://github.com/markgoho/doula-cloud/issues/1094)).** Five to ten years of storage and backup per departed Practice, inside the audit and security surface, for a Practice that pays nothing further — against one precheck at initiation. 45 CFR §164.504(e)(2)(ii)(J)'s return-if-feasible path also points at handing the records over rather than holding them, and export already makes that feasible.

**Deleting the `practices` row.** The same argument ADR-0027 makes for `clients`, one table wider: it would take fifty-odd related tables with it or leave them orphaned, and DoulaCloud's own billing record is not the Practice's to delete.

**Requiring an Owner to erase every Client by hand before deleting the Practice.** A 14-doula agency can carry hundreds of Client records; asking an Owner to run erasure that many times by hand is not a real requirement, it is a way of not building the cascade.

**No restore window, matching Client erasure's own immediacy.** Rejected specifically because this act can end other people's access, not only the actor's own — Client erasure only ever costs the Client who asked, or the Practice that ran it on her behalf.

**Refunding the unspent Credit balance.** Considered and left open at triage until [#285](https://github.com/markgoho/doula-cloud/issues/285) and [#286](https://github.com/markgoho/doula-cloud/issues/286) settled what a Credit costs and buys. Once both closed, forfeiture was chosen: a Credit is not a subscription payment owed back on cancellation, and refunding would need to reconcile against per-lot refund eligibility (`credit_ledger`'s own three-year purchased-lot window) for a Practice that, by definition, will not be back to dispute it.

**Deleting the Practice's own Stripe Connect account.** It belongs to the Practice, on the Practice's own Stripe login, not to DoulaCloud to close on its behalf.

**A second explicit confirmation at day 30.** The Owner already confirmed once, with the consequence stated in full, at initiation. A second prompt with nobody left to answer it would either block finalization forever or become a formality nobody reads — the same reasoning `staff.ts`'s `X-Confirmed` backstop settles once, at the point where a person is actually looking at the screen.
