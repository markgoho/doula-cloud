# Flags

A **Flag** turns a piece of work on or off in production with no deploy. The Platform operator changes it at [ops.doula.cloud/flags](https://ops.doula.cloud/flags): for everyone, for one Practice, or for a **Segment**, a named list of Practices. Every change asks for a fresh authenticator code and is in the Operator log. Built on [#2732](https://github.com/markgoho/doula-cloud/issues/2732).

A Flag is on for a Practice when any of these is true:

- it is on for everyone
- it lists the Practice
- it lists a Segment the Practice is in

Everything else is off: a Flag nobody has touched, a request with no Practice, and a database that does not answer. Turning a Flag off for everyone leaves it on for whatever it still lists; remove those too to turn it off completely.

A change holds from the next request `doula-api` serves, because the answer is read from the database each time and never cached there. An app already open learns it the next time it reads the Practice's session.

## Add a Flag

1. In `api/internal/flag/flag.go`, add a `Key` constant, a `Flag` variable with a one-line description and the number of the issue that owns it, and list the variable in `registered`.
2. Run `go test -run TestResponses_AreCurrent -update-bff-types .` in `api/`, and `go test -run TestResponses_AreCurrent -update-ops-types .` in `api/cmd/ops`, so both apps' types know the key.
3. Refuse the new write in the BFF: `flag.Enabled(ctx, tx, flag.YourFlag, practiceID)`. This is the check that counts. If the database fails inside a transaction, the answer is off and that transaction can do nothing more, so the write fails too.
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

`example` is the one Flag that stays. It gates nothing, so a change in ops can be checked from end to end without a Practice noticing.
