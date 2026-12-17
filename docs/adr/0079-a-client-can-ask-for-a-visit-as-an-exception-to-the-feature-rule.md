# A Client can ask for a Visit, built as an exception to the feature rule

> **Note, 2026-12-17.** The feature rule this ADR is an exception to is retired: see the amendment at the top of [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md). What is decided here about the feature itself stands. The sentences that test a later feature against the rule no longer apply.

Status: accepted, 2026-12-17. Built on [#3685](https://github.com/markgoho/doula-cloud/issues/3685), decided on [#3683](https://github.com/markgoho/doula-cloud/issues/3683).

[ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md)'s fourth position is the feature rule: "A feature ships when a Practice cannot run one Engagement from intake to care ended using only DoulaCloud without it", "never because a competitor has it". A Client asking for a Visit from the portal does not pass it, and the founder decided to build it anyway.

On 2026-12-17 the founder asked on #3683: "do we have a concept of Visit request where a CLient can request a visit? that would be very cool to build", and then: "yes, Visit requests would be purely request". After the drawing of both screens he picked, in his words: "this is PERFECT, take your recomemndations, Pick Days, On top".

The feature rule was checked on #3683 the same day:

- A Practice can run an Engagement without it. A Client who wants a Visit sends a Message, and the Doula or an Admin adds the Visit. The Messages screen already carries the ask.
- No field note, persona record or Practice has asked for it. ADR-0048's other route, "when more than one Practice asks for the same thing or her act on the product shows it", is not met either.

The case against is the one above: it saves a Client a sentence and a Doula a read, and nothing stops without it. A message can also be buried under the ones after it, and the founder's reason for building it is that a request stays in sight until someone answers it. That is a reason about how the product feels to a Client and a Doula, and it is the only one he gave.

This ADR supersedes nothing. ADR-0048 is unchanged and gains a note pointing here. Nothing else may cite this exception: a feature proposed because a competitor has it, or because it would be very cool, is tested against ADR-0048 as written.

**A Client can ask, from her portal, for a Visit on her Engagement: one or more days, optionally a time of day and a note. It is a request and never booking. No Doula's free time is shown, and nothing is on the Schedule until Staff add the Visit. One request waits per Engagement, and Staff answer it by adding the Visit or by replying.**

## The decision

### What a request is

- **Days, not a time.** One to 14 calendar days from the Practice's today ([ADR-0036](0036-a-practice-carries-one-timezone-and-it-decides-what-a-calendar-day-means.md)): today and the 13 after. The BFF sends those 14 days with the request, so the screen never works out a day in the browser's zone. A past day, a day beyond the 14 and a day that is not a date are refused.
- **Times of day.** Any of morning, afternoon, evening, or none. They are a preference, not a slot.
- **A note.** Up to 500 characters, optional, plain text.
- **One waiting request per Engagement.** The database holds it: a second ask while one waits is refused. She changes the one she has.
- **Four states.** `waiting`; `added`, when Staff added the Visit that answers it; `closed`, when Staff replied to it or care ended; `canceled`, when she withdrew it. Only a waiting request is shown to her or to Staff, and each state records who ended it and when.
- **Care that has ended takes none.** Completing care closes a waiting request in the same transaction. A Client with an erased or merged record asks for nothing, as for every other Client act.
- **After a loss nothing changes.** The screen, the mail and the activity lines name no birth and no baby ([ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md)).

### Who reads it and who answers

The people who read and write that Engagement's Visits: Owner and Admin, a Doula on the Engagement, and a contractor Doula only with a granted Attachment ([ADR-0006](0006-read-follows-the-role.md), [ADR-0008](0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md)). A Doula who may not name a colleague adds the Visit for herself only, as she does for any Visit.

### How it is answered

- **Adding the Visit answers it.** The Visit's create takes an optional `visitRequestId`. The Visit and the answer are one transaction, and there is no second path that creates a Visit.
- **A reply can close it.** The Message's create takes an optional `closesVisitRequestId` from a Staff member, in the same transaction as the Message.
- **Two answering at once leave one answer.** The second is told with a 409 and its own code, `VISIT_REQUEST_NOT_WAITING`, and nothing it sent is stored.

### What tells whom

- **A new request** is a Platform Notification ([ADR-0009](0009-notification-is-one-term-two-voices-keyed-by-recipient.md)) to the Doulas with a granted Attachment on the Engagement, or to every Owner and Admin when none is on it. It carries nothing she wrote.
- **A Visit added for her request** is a Practice Notification to her, carrying nothing about the request and naming no Practice.
- **Changing or canceling sends nothing.** Asking is limited per Client, per Engagement and per address, so asking and canceling again and again cannot become a stream of mail.
- **No reminder, no expiry, no automatic answer.** A request nobody answered stays until somebody does or she cancels it, because a date is a trigger only when someone set it ([ADR-0043](0043-a-date-is-a-trigger-only-when-someone-set-it.md)).

### Audit trail

Five Activity actions on the Engagement, on both ledgers: `visit_requested`, `visit_request_changed`, `visit_request_canceled`, `visit_request_answered`, `visit_request_closed`. A Client's own acts name her; a Staff act names the Staff member, shown to the Client as her Practice. None names what was asked.

### Erasure, merge, export, deletion

- **Erasure** empties the note and cancels a waiting request, and counts them on the erased record. The days stay, as an Engagement's dates do.
- **A merge** moves the Engagement and so its requests. Nothing is repointed.
- **The export** gains `visit_request.csv`.
- **Practice deletion** reaches it through the Erasure of each Client.

## What is refused

- **Self-booking.** A Client does not pick a time on a Doula's calendar and does not see one.
- **Published availability.** No screen shows a Doula's free time.
- **A reminder that chases.** Neither a Doula nor a Client is told about a request that is still waiting.
- **A request without an Engagement,** from a stranger. That is a Consultation Request, and it is a separate record.

## What was considered instead

- **Nothing: keep the ask in Messages.** This is what the feature rule says. Taken against, for the reason above.
- **Self-booking against a Doula's open hours.** Refused by the founder: "purely request".
- **A request that expires after some days.** Refused: an expiry is a date nobody set.
- **Reusing the Engagement Request.** That record is Staff asking a Practice to start work. A Client's ask for a Visit on work already started shares none of its states or readers.

## Consequences

- `GLOSSARY.md` gains **Visit Request**, kept apart from **Consultation Request** and **Engagement Request**.
- A Client reads "request a visit" and "your request". The capitalized term is for Staff and for this repository.
- ADR-0048 gains a note, as it did for ADR-0070, and the rule is unchanged.
- The list of waiting requests has no cursor. One request waits per Engagement, so it is as long as the Practice's Engagements that have one, and the read costs one query however long it is.
