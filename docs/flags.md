# Flags

A **Flag** turns a piece of work on or off in production with no deploy. The Platform operator changes it at [ops.doula.cloud/flags](https://ops.doula.cloud/flags): for everyone, for one Practice, or for a **Segment**, a named list of Practices. Every change made there asks for your passkey, or your password and a fresh authenticator code, and every change is in the Operator log. Built on [#2732](https://github.com/markgoho/doula-cloud/issues/2732).

A Flag is on for a Practice when any of these is true:

- it is on for everyone
- it lists the Practice
- it lists a Segment the Practice is in

Everything else is off: a Flag nobody has touched, a request with no Practice (a public page asks differently, below), and a database that does not answer. Turning a Flag off for everyone leaves it on for whatever it still lists; remove those too to turn it off completely.

Claude can also turn a Flag on or off, for one Practice or for everyone, through [the connector in ops](adr/0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md#amendment-2026-12-24-claude-reads-ops-and-changes-a-flag-for-one-practice-through-a-connector), once the operator approves it in Claude. That change asks for no code, and the Operator log shows it as "through Claude". A Flag for a Segment is changed only in ops.

A public page has no Practice to ask about. `flag.EnabledForEveryone(ctx, db, flag.YourFlag)` is on only when the Flag is on for everyone ([#4571](https://github.com/markgoho/doula-cloud/issues/4571)): one that is on for a Practice or a Segment is off there, and so is a database that does not answer. For a Flag that only such a page reads, turning it on for one Practice or a Segment does nothing, so its description says so. `flag.Enabled` with no Practice still answers off, whatever the Flag.

A change holds from the next request `doula-api` serves, because the answer is read from the database each time and never cached there. An app already open learns it the next time it reads the Practice's session.

## Add a Flag

1. In `api/internal/flag/flag.go`, add a `Key` constant, a `Flag` variable with a one-line description and the number of the issue that owns it, and list the variable in `registered`.
2. Run `go test -run TestResponses_AreCurrent -update-bff-types .` in `api/`, and `go test -run TestResponses_AreCurrent -update-ops-types .` in `api/cmd/ops`, so both apps' types know the key.
3. Refuse the new write in the BFF: `flag.Enabled(ctx, tx, flag.YourFlag, practiceID)`. A public page with no Practice asks `flag.EnabledForEveryone` instead. This is the check that counts. If the database fails inside a transaction, the answer is off and that transaction can do nothing more, so the write fails too.
4. Leave the way in out of the app: `page.data.session.flags` holds the keys that are on for the Practice. It is kept when the connection drops, like the rest of the session, and it decides only what is drawn.
5. On the owning issue, say what happens to the records made while the Flag was on, if it is turned off.

A misspelled key does not compile, in Go or in TypeScript. A new Flag is off everywhere until it is turned on in ops, and the local stack has its own database, so what is on there says nothing about production.

## What a Flag may gate

**New writes, never reads.** A Practice that made a record while the Flag was on can still open it, export it and erase it after the Flag is off. Webhooks and background work keep running for those records too: a payment that arrives after the Flag is off is still recorded.

**Never a migration.** A migration runs for every Practice at once and cannot read a Flag. It ships in its own pull request, ahead of the code behind the Flag, and only adds: the code already running has to work with the new schema.

A rename or a drop takes three steps, each deployed before the next:

1. Add the new column.
2. Write both columns, and backfill the new one from the old.
3. Once nothing reads the old column, drop it in a later migration.

## Remove a Flag

Removing the Flag is part of finishing the feature. The pull request that closes the owning issue deletes the constant, the variable, its entry in `registered` and every check, and regenerates the types. Then nothing asks for the key, and a row left in the database does nothing.

`example` stays. It gates nothing, so a change in ops can be checked from end to end without a Practice noticing.

`medicaid-billing` stays until the founder decides to remove it. That is a decision, not a cleanup: no other issue's close takes it out, and it is owned by [#335](https://github.com/markgoho/doula-cloud/issues/335).

`qa` stays too ([#4568](https://github.com/markgoho/doula-cloud/issues/4568)). It is the Q&A's off switch, which turns the page's answers off with no deploy if they go wrong or cost too much.

## The Q&A

`qa` is read by one public endpoint, `POST /api/public/questions`, through `flag.EnabledForEveryone`: on for everyone or off, so turning it on for a Practice or a Segment does nothing. While it is off, the endpoint answers with the line that points to hello@doula.cloud, asks no model and keeps no question. The questions already kept stay readable in ops, and are still deleted at 24 months.

## Medicaid billing

`medicaid-billing` ([#4608](https://github.com/markgoho/doula-cloud/issues/4608)) is off in production for every Practice until the founder turns it on, one Practice at a time and later for everyone. While it is off:

- Each write that reaches a payer or the clearinghouse, or is a step only toward one, is refused with `409 MEDICAID_BILLING_OFF`. `medicaidbilling.Behind` wraps them where they are mounted, and `api/medicaid_billing_flag_test.go` lists each one, and each Claims write left open with the reason. A new Claims write fails that test until it is in one list.
- Recording a Medicaid, Medicaid Managed Care or TRICARE Payer saves it and asks for no eligibility check.
- Settings has one row, Medicaid billing, whose page says it is not on yet and opens the Feedback drawer. The app draws no other Claims screen, and the address of one goes to that page. That is stricter than "never reads" above, because the founder only ever turns this Flag on: a Practice with it off has no Claim to open. The BFF still answers every read, so the export and the Erasure of a Claim's records do not depend on the Flag.
- Superbills, and the refusal to raise an Invoice for a Client Medicaid pays for, are the same as with it on.

The local and e2e stacks turn it on for every Practice (`app/e2e/stack.ts`).

**To turn it on for the first Practice:**

1. Agree with its Owner that it will bill Medicaid through DoulaCloud. The first one is the Practice of [the first real Claim (#4533)](https://github.com/markgoho/doula-cloud/issues/4533).
2. At [ops.doula.cloud/flags](https://ops.doula.cloud/flags), open `medicaid-billing`, add that Practice by name and confirm with your passkey, or your password and a fresh authenticator code. The Operator log keeps who did it and when.
3. Ask the Owner to open Settings, Claims. It appears the next time the app reads the Practice's session. The Owner accepts the business associate agreement there, and no check, enrollment or Claim is sent before that.
4. For a Medicaid Payer recorded while the Flag was off, press **Check eligibility** on the Engagement: turning the Flag on asks for no check by itself.

## AI assistants

`assistants` ([#4636](https://github.com/markgoho/doula-cloud/issues/4636), [ADR-0086](adr/0086-an-owner-or-admin-connects-an-ai-assistant-to-one-practice-and-nothing-about-a-client-goes-through-it.md)) is off for every Practice until the founder has used it with Claude. While it is off, a connection cannot be made, and one made earlier gets the same answer as a token nobody holds, for its lookups too. Its row in Settings goes as well, since nothing connected there can reach DoulaCloud. That is stricter than "never reads" above: a lookup sends the answer outside the app. It goes from the code once it is on for everyone.
