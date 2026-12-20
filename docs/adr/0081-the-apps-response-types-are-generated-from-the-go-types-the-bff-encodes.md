# The app's response types are generated from the Go types the BFF encodes

Status: accepted, 2026-12-20. Built on [#3790](https://github.com/markgoho/doula-cloud/issues/3790), after [#3780](https://github.com/markgoho/doula-cloud/issues/3780) put every response body behind `readJson<T>`.

`readJson<T>` is a typed cast. The `T` at each of about 150 sites in `app/src` was an interface written by hand to mirror a Go struct, and nothing checked the two agreed. Renaming or dropping a field in `api/` type-checked in the app and failed in a browser. Moving the first paths over found five places where the copy had already drifted (listed under "What the first move found").

**The app's response types are written by `api/tools/tsgen` from the Go types the handlers encode, committed as `app/src/lib/bff.generated.ts`. A Go test fails when the file is out of date, and the app's own type check fails where it reads a field that is gone.**

## The decision

- **One generator, reading the types the encoder sees.** `tsgen.Generator` walks a Go type with `reflect` and follows `encoding/json/v2`, the one JSON package the API uses ([api-design.md](../api-design.md), "One JSON Package"): a field's name and omission from its tag, a nil pointer as `T | null`, `omitempty` and `omitzero` as `?:`, a nil slice as `[]` (so a slice is `T[]`, never `T[] | null`), an embedded struct inlined, `time.Time` as `string`, `uuid.UUID` and other text marshalers as `string`, a named string type with typed constants as the union of them (`PortalinviteState`, `ContractsStatus`). A type that encodes itself with `MarshalJSON`, a generic instance, a map key JSON cannot name and a `format:` option the generator has no reading for are refused with the type's name, not guessed at.
- **The registry is `tsgen.Responses()`.** A read moves over by adding the Go response type there, running `go run ./tools/tsgen/cmd/tsgen` in `api/`, and replacing the hand-written interface in `app/src` with an alias of the generated one. Everything the type holds follows it into the file. The app keeps its own names for what it already called something (`Invoice`, `Contract`, `ClientListItem`) as aliases, so a screen's imports do not change.
- **The drift check is a Go test.** `TestResponses_AreCurrent` renders the module and compares it with the committed file. It runs in the `api` job with every other Go test, on any change under `api/`: a DTO field the registry reaches fails there until the file is written again, and the written file lands in the same PR as the Go change. The app job's `svelte-check` then fails on every line that read the old shape, before a browser does.
- **A plain `string` is fixed in Go, not in the app.** Where the app had a union (`'draft' | 'sent' | 'signed' | 'voided'`) and the DTO field was a `string`, the upstream fix is a named Go type with constants, which the generator turns into the same union. This PR did it for the fields the moved reads carry: `client.CareGroup` and `client.Attention`, `portalinvite.Delivery`, `payments.BillingMode`, `payments.ActivePaymentKind` and `payments.PaymentMethod` on the Invoice and Payment, `contracts.Status`, `contracts.ReminderDelivery` and `contracts.RemindWithheld`. A field left a `string` is a `string` in the app too.
- **Nothing changes at runtime.** The types are erased. No schema ships to the browser, no response is parsed twice, and the offline-maybe reads ([ADR-0059](0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md)) and the held reads ([ADR-0078](0078-a-page-visited-before-draws-what-it-last-read-and-reads-again-behind-it.md)) keep the same JSON under the same keys.

## Why the others lose

- **OpenAPI.** The description has to come from somewhere. Written by hand it is a third copy of every DTO, beside the Go struct and the TypeScript one it was meant to replace, and the generator from Go source (annotation comments) is the same third copy in comments. Generated from the types it is what `tsgen` already is, plus a document format and a TypeScript generator nobody here reads. There is one consumer, in the same repository, built and deployed with the BFF; the thing OpenAPI is for, a contract between parties who do not share a build, is not the situation.
- **A tool that reads Go source (tygo and kin).** It sees the text of a struct, not the type the encoder sees, so every rule above (`omitzero`, what `omitempty` keeps under v2, an embedded struct, a nil slice, a text marshaler, the constants of a named string) would be a configuration entry or a guess to verify against `encoding/json/v2` again on each upgrade of the tool. It adds a module dependency for a step that is a few hundred lines of Go with the standard library, and it cannot say no to a type it does not understand. The generator here refuses.
- **A runtime schema at the boundary (zod, valibot).** It is the only option that checks a response the browser actually received, and it costs the most where the cost matters: library bytes on the first load and a parse of every body on a slow connection, on every read the offline-maybe app makes, with a schema per read that is itself a hand-written copy unless it is generated, which is this ADR plus a runtime. It adds code that the 100% coverage gate asks a test for, and it fails in the browser, which is the failure this ADR exists to move. The case a schema alone covers, a deployed app talking to a newer BFF, is the one `versionSkew.ts` already handles for the whole app, not field by field. A schema for one response where the cost is worth it (money a person is about to act on) can still be written at that site and typed from the generated type; this ADR does not forbid it.

## What it does not check

- **Which type a handler encodes.** Handlers write `apierr.WriteJSON(w, status, v any)`, so the registry says what a route returns by convention, not by the compiler. A handler that starts returning another struct passes the drift test. Typing the writer by route is the redesign that closes this, [#3808](https://github.com/markgoho/doula-cloud/issues/3808).
- **A field the app does not read, and a hand-written interface that is not an alias.** A read that names its own interface is still a cast. The rule from here: a response body is typed from `bff.generated.ts`, and a new DTO a screen reads is added to `Responses()` in the PR that adds the read.
- **`ops/`.** Its DTOs live in `package main` under `api/cmd/ops`, which no package can import, so they need the types moved before the registry can name them. Also in [#3808](https://github.com/markgoho/doula-cloud/issues/3808).

## What the first move found

Replacing the hand-written interfaces with the generated ones failed the app's type check at once, in five places, each a copy that had drifted:

- The Practice-wide Invoices list read `activePaymentKind` and `activePaymentMethod` off each row to say "Paid Jul 4, card" or "check", and the BFF never sent either. The row never said how it was paid. `PracticeInvoiceView` now carries both.
- `paymentProcessing` and `emailSuppressed` were `?` in the app and always sent by the BFF; fixtures and specs in eleven files omitted them, so those tests drew rows the BFF would never send.
- `OwedSummary` in the app left out `openCount` and `overdueCount`, which the BFF sends.
- A fixture of a Practice Invoice row carried a payment kind the row does not have.
- Four unions the app wrote by hand (portal invite state and delivery, the care group and attention of a Client, Contract status) had no Go type behind them, so a new value in Go would have reached the screen as a string no `switch` handled.

## Consequences

- A Go change to a registered DTO is two files in one PR, the struct and the generated module, and a person sees what the app reads change in the diff.
- The remaining `readJson` sites move as each screen is touched or in a sweep; each is the same three steps. They are listed on #3790.
- The generator is dev tooling under `api/tools/`, tested by its own spec and outside the coverage requirement, as `covcheck` is.
