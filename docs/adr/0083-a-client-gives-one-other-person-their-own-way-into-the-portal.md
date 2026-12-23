# A Client gives one other person their own way into the portal

Status: accepted, 2026-12-23. Decided on [#3941](https://github.com/markgoho/doula-cloud/issues/3941), built on [#4243](https://github.com/markgoho/doula-cloud/issues/4243).

A Client often has someone beside them: a partner, a mother, a friend who will drive them to the birth. Until now that person got in by using the Client's own mailbox, because a sign-in link is sent there. They then saw everything the Client sees, could sign and pay as the Client, and wrote Messages under the Client's name. [ADR-0026](0026-two-populations-two-sign-in-methods-and-one-token-table.md) accepted that as a risk and said a partner who needs access needs their own invitation. This is that invitation.

**A Client can invite one person to follow one Engagement. That person signs in with their own Portal Account, reads what helps on the day, and reads and writes Messages only if the Client says so. The Client alone gives this access, changes it and ends it. Contracts and money stay with the Client.**

The person is a **Support Person** in this repository. On a screen they are their own name.

## What the founder decided, and what the build decided

The founder decided on 2026-12-23, on #3941: this is built before launch; the Client invites one person; the Client chooses whether that person sees Messages; the Client can remove them at any time; Contracts and money stay with the Client.

Everything else below is the build's position. The one that matters most is [what happens after a loss](#after-a-loss), which the founder did not speak to.

## Who gives it

- **Only the Client.** No Staff member of any role can invite, change or remove a Support Person, and no endpoint of theirs does it. A Practice that thinks someone should lose access tells the Client. Staff read that a second person has access: the name, whether the invitation is waiting, expired or accepted, and whether they see Messages. Staff do not read the address, which the Client gave to DoulaCloud and not to the Practice.
- **For one Engagement, not for the Client.** Access given for one baby does not carry into the next one. A Client who has forgotten it gives nothing away two years later, and every portal route is already keyed by Engagement.
- **One person at a time.** The database holds it: one row per Engagement that has not ended. Inviting again while an invitation waits replaces it, and the first link stops working. The same address is the same person with a new link. A different address ends the first person's row and starts another, so both are on record. Once someone has accepted, the Client removes them before inviting someone else.
- **The invitation is a link sent by email**, good for 7 days and for one use, as the Client's own is. The mail and the page it opens name no Client and no Practice, because an address can be typed wrong. The answer to the Client never says whether that address already signs in to DoulaCloud.
- **Not the Client's own address**, and not one mail to which is suppressed ([ADR-0029](0029-email-suppression-is-address-keyed-and-outbox-wide.md)).
- **A Client whose record is erased or merged away invites nobody**, as for every other act of theirs. Removing always works.

## What they read and write

| On the Engagement | A Support Person |
| --- | --- |
| The care: the Practice's name, its number for urgent calls, the due date where the Client is shown one | Reads |
| Visits, with the name and picture of the Doula on each | Reads |
| The hours in the Contract that are used and left, and the Visits that used them, with no rate and no worth ([ADR-0084](0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md), added 2026-12-23) | Reads |
| The Birth Plan, on screen and as a PDF | Reads |
| Messages and their attachments | Reads and writes, only while the Client says so |
| Marking the Birth Plan read | Refused, and they are not told whether the Client has |
| Contracts | Refused |
| Invoices, payments, receipts, Superbills, and who pays for the care | Refused |
| The list for a Visit, and asking for a Visit | Refused |
| The Doulas the Client is asked to pick from, and the pick ([#4289](https://github.com/markgoho/doula-cloud/issues/4289)) | Refused, and they are not told there is one |
| The Activity ledger | Refused |
| Notifications: push, email, and the setting for them | Refused |
| Inviting, changing or removing a Support Person | Refused |

- **A Message they write names them.** Staff and the Client both read their name on it, and it keeps the name after they are removed. It counts as a Message from the Client's side when the product works out whether a thread is **Unanswered**: a question is waiting for an answer whoever in the family asked it.
- **The Birth Plan carries the Client's legal name**, as it does for everyone who is handed one. It is a document for a hospital.
- **They get no notifications.** A push subscription outlives a page and an email outlives a session, so each would be a way for something to arrive after access has ended. They read Messages when they open the portal. The Client's own notifications are unchanged.

## A new portal route refuses them until someone opens it

The refusal is held in three places, and each one refuses on its own.

1. **The router.** `clientauth.Middleware` admits the Client alone. A route a Support Person may use is mounted with `clientauth.OpenToSupportPerson` instead, naming what it needs: the care, or Messages.
2. **The handler.** A handler must also be written as one that serves both (`clientauth.SharedHandler`). A handler that is not refuses them, even behind the wrong middleware.
3. **The database.** While a request belongs to a Support Person, restrictive row-level policies hide the Contracts, the money, the Visit requests and lists, the ledger and the notification settings, hide Messages unless the Client says otherwise, and let a Message be written only under that person's own name. A test fails when a table a Client can read is neither hidden nor named as open.

`api/support_person_guardrail_test.go` walks every portal route the router holds and fails on a route that answers a Support Person and is not on its short list. A route added tomorrow is refused with no one having thought of it.

## How it ends

- **The Client removes them**, and the next request they make is refused. Taking Messages back works the same way. Neither is remembered in the session: each request reads the row. A page already open keeps what is on it until it next asks.
- **What goes and what stays.** The address and the link to their login are cleared. The name stays, because Messages carry it. If the login now reaches nothing, no care of their own and no one else's, it is deleted and its sessions end.
- **The care ending does not end it.** Completing an Engagement leaves the Client's portal open ([ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md)), and so it leaves this open.
- **A Practice in its deletion window is closed to them**, as it is to everyone.
- **They cannot leave by themselves.** They ask the Client. Nothing reaches them in the meantime, because nothing is sent to them.

## After a loss

**This is the build's position. The founder has not confirmed it.**

Access does not change by itself. A Support Person reads what the Client reads under ADR-0015 and never more: no due date, and no Birth Plan where the Client is offered none. They are never told the outcome, which is Staff-only. The Client can still remove them at once.

Ending access when a loss is recorded was considered and refused. The person who was going to be at the birth is often the person beside the Client afterwards, and cutting them off would tell them something the Client may not have said yet, at a moment nobody chose. Asking the Client whether to keep it was refused too: a question that appears only after a loss is a question about the loss.

## When the person is someone else here too

- **A Client in their own right**, at the same Practice or another: one login, and each piece of care is listed apart. The one that is not theirs says whose it is. Each request is answered as what they are on that Engagement, so the two never mix.
- **A Support Person to two people**, at one Practice or at two: the same.
- **A Staff member, even of the same Practice:** two logins, as for a Staff member who is a Client (ADR-0026). The record does not join them, and the warning about replacing one session with another is the existing one.
- **The Client on this Engagement:** refused at the invitation, and again when the link is used.
- **Opening the link in the Client's own browser** signs the Client out there, because a browser holds one portal session. The first press of Continue is refused with that warning, and nothing is spent until the second. A person with no session there, or their own, is not asked.

## Merge, erasure, export

- **A merge** ([ADR-0040](0040-a-client-record-merges-and-the-engagement-moves-with-her.md)) moves the Engagement and so the access. It ends only where the Support Person's login is now the surviving Client's own.
- **Erasure** ([ADR-0027](0027-erasure-redacts-in-place-and-shreds-the-key.md)) ends the access on every Engagement of the Client's, past ones included. The name becomes "Erased person", the address and login link are cleared, and a waiting invitation is stopped. Messages they wrote stay, as the Client's do. The Erasure record counts them.
- **The Practice's export** gains `support_person.csv`: the name, the Messages setting and the dates, without the address. A Message and an Activity entry say which Support Person wrote or did it.
- **Practice deletion** reaches it through the Erasure of each Client.

## Audit trail

Five Activity actions on the Engagement: `support_person_invited`, `support_person_joined`, `support_person_messages_shared`, `support_person_messages_stopped`, `support_person_removed`. Joining is the Support Person's own act and names them, which makes a fifth kind of actor beside [ADR-0022](0022-one-activity-log-with-a-subject-and-three-kinds-of-actor.md)'s. The rest are the Client's. The Client and the Practice both read all five. None carries the address. Each names its person by the id of their row, and an invitation says whether it included Messages. A Practice reads the name from that row, so an Erasure reaches every entry at once. The Client's own ledger says "the person you invited": it carries no detail of any entry ([#1150](https://github.com/markgoho/doula-cloud/issues/1150)).

## What it costs

- A Client who wants two people following along has to choose one.
- A Client who has another baby at the same Practice invites the person again.
- The Practice learns a name the Client may not have mentioned. The invite screen says so before it is sent.
- Every new portal feature has one more question to answer. Its default answer is no.
