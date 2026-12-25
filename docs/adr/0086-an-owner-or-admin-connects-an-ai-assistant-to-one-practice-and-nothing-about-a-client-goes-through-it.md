# An Owner or Admin connects an AI assistant to one Practice, and nothing about a Client goes through it

Status: accepted, 2026-12-25. Decided by the founder on [#4636](https://github.com/markgoho/doula-cloud/issues/4636), which holds what it covers. This record adds how the sign-in works beside [ADR-0026](0026-two-populations-two-sign-in-methods-and-one-token-table.md), and what may never go through.

The founder asked on 2026-12-24 for a connector for DoulaCloud itself: "many doulas who are using AI would love to sign up for the service and essentially just run it from Claude". An assistant is another company's service, and what it is given leaves DoulaCloud. So the first version starts without Client details.

**An Owner or an Admin can connect their own AI assistant to one Practice. It can look up how the Practice is set up and what its totals are, and it can suggest wording. It is never given a Client's record, and it never saves, sends, pays, deletes or gives access.**

## What may go through

- **How the Practice is set up**: which parts of setup are done, the Contract terms, and the Care Plan and Birth Plan questions.
- **Totals**: unpaid and overdue Invoices, Contracts waiting for a signature, Messages waiting for a reply, Visits this week, and Credits held.
- **The address of a page in the app**, from a written list of pages. No page in the list is about one Client.
- **Wording it suggests** for the Contract terms and the two plans' questions.

## What may never go through

- **Anything about one Client**: a name, a date, an amount, a record number, or a row of any list.
- **An amount that is really one Client's.** A total of money is one Client's amount when only one Client owes it, and two totals side by side give a third by subtraction. So an amount is given only when at least two Clients are behind it, and behind what is left when the overdue amount is taken from it. Otherwise only the count is given, and the answer says so.
- **A date of any kind on a total.** "Visits this week" is a count.
- **Any act.** Sending to a Client, moving money, buying Credits, starting an Engagement, deleting, and changing who has access stay in the app. The assistant can give the address of the page.

One thing is left to see. Totals read at two times show what changed between them, such as one more unpaid Invoice and the larger amount. No answer says whose it is.

What the assistant is given is a written list of tools in `api/internal/assistant`, and a test holds the list. Adding one is a change to this decision, and needs a line here.

The Contract terms and the questions are given in the Practice's own words. If a person has typed a Client's name into them, the name goes with them. The screen that connects an assistant says that the wording is shared.

## A suggestion waits for a person

A suggestion changes nothing. It waits in Settings beside the wording in use, until a person who may change that wording saves it there or discards it. One waits for each thing it would change, and a newer one takes the older one's place. The save is the same save as always, by the same person, with the same checks. Activity records that person, and that the wording came through an assistant.

An Admin's assistant can suggest the Contract terms too. Until 2026-12-24 only an Owner's could, because only an Owner changed them ([#4605](https://github.com/markgoho/doula-cloud/issues/4605)).

## Signing in

**The assistant sends the person to DoulaCloud's own page, and never sees a password.** The person signs in the way ADR-0026 describes, second factor included, picks one Practice, and approves. The assistant is then given tokens of its own, with OAuth 2.1 and PKCE as the Model Context Protocol asks. ADR-0026's sessions are unchanged.

- **An assistant's token is not a session.** It opens one address, `/api/assistant`, and no other route reads it. A session cookie doesn't open that address either.
- **It is that person at that Practice, checked at each request.** The connection belongs to the Membership and is deleted with it. A request passes the same gates as the person's own: the Membership, the second factor where the Practice requires one, a Practice waiting to be deleted, and Terms waiting for an Owner. Then it has to be an Owner or an Admin. A connection approved without a second factor stops working at a Practice that starts to require one, until the person connects again with it.
- **It ends** when the person or another Owner or Admin disconnects it, when the Membership ends, when the role changes to one that can't connect, when every session for that login is ended, and when an Owner turns assistants off for the Practice. Turning them off ends every connection there, and turning them on again brings none back.
- **An access token lasts an hour.** A refresh token lasts 90 days, is replaced at each use, and ends the connection if an old one turns up again more than a minute later. A code lasts five minutes and is spent once. Only hashes are kept.
- **Using an assistant is not the Owner's activity.** It doesn't move the date that dormancy counts from, because the law asks for a login by the Owner.

**Only assistants on a list in the code can connect: Claude and ChatGPT**, each by the address its maker publishes for its sign-in and the one address the answer goes back to. DoulaCloud registers no one on request and fetches no one's description of themselves. Someone else's program can't call itself Claude on the approval page.

It is not the key the ops connector uses ([#4632](https://github.com/markgoho/doula-cloud/issues/4632)). That key belongs to the one platform operator. This is for people who should never have to handle a key.

## Considered and rejected

- **A key the person pastes into the assistant.** It works in fewer assistants, it gets copied into places it shouldn't be, and it says nothing about the second factor.
- **Letting any assistant register.** The protocol allows it. The approval page would then show a name that nobody checked.
- **Assistants that run on the person's own computer, such as Claude Code.** Their answer goes back to an address on that computer, which any other program there can use too. They can be added when someone asks.
- **Hiding a Client's name and giving the rest.** A due date and a town are enough to know who it is.
- **An assistant that saves, with an undo.** Contract terms are what a Client signs. A person reads them first.

## Consequences

- The Privacy Policy describes an assistant as something a Practice can connect. Every sentence there about one has to stay true of the code.
- The connector opens behind a Flag, `assistants`.
- An assistant that reads or changes a Client's record is a separate decision. It needs the maker's agreement as a business associate where a Practice bills Medicaid, and what the Client is told.
