# The app's response types are generated from the Go types the BFF encodes

Status: accepted, 2026-12-20. Built on [#3790](https://github.com/markgoho/doula-cloud/issues/3790), after [#3780](https://github.com/markgoho/doula-cloud/issues/3780) put every response body behind `readJson<T>`.

`readJson<T>` is a typed cast. The `T` at each of about 150 sites in `app/src` was an interface written by hand to mirror a Go struct, and nothing checked the two agreed. Renaming or dropping a field in `api/` type-checked in the app and failed in a browser. Moving the first paths over found five places where the copy had already drifted (listed under "What the first move found").

**The app's response types are written by `api/tools/tsgen` from the Go types the handlers encode, committed as `app/src/lib/bff.generated.ts`. A Go test fails when the file is out of date, and the app's own type check fails where it reads a field that is gone.**

## The decision

- **One generator, reading the types the encoder sees.** `tsgen.Generator` walks a Go type with `reflect` and follows `encoding/json/v2`, the one JSON package the API uses ([api-design.md](../api-design.md), "One JSON Package"): a field's name and omission from its tag, a nil pointer as `T | null`, `omitempty` and `omitzero` as `?:`, a nil slice as `[]` (so a slice is `T[]`, never `T[] | null`), an embedded struct inlined, `time.Time` as `string`, `uuid.UUID` and other text marshalers as `string`, a named string type with typed constants as the union of them (`PortalinviteState`, `ContractsStatus`). A type that encodes itself with `MarshalJSON`, a generic instance, a map key JSON cannot name and a `format:` option the generator has no reading for are refused with the type's name, not guessed at.
- **The registry is the route table** (amended 2026-12-20, [#3808](https://github.com/markgoho/doula-cloud/issues/3808); the first version kept a second list, `tsgen.Responses()`). A route declares the body it answers with by what its handler is built from, and the generator reads the declarations off the routes `routes()` mounted. A read moves over by building its handler with a type, running the update command in `api/`, and replacing the hand-written interface in `app/src` with an alias of the generated one. Everything the type holds follows it into the file. The app keeps its own names for what it already called something (`Invoice`, `Contract`, `ClientListItem`) as aliases, so a screen's imports do not change.
- **The drift check is a Go test.** `TestResponses_AreCurrent` (in `api/`, beside the route table it reads) renders the module and compares it with the committed file; `go test -run TestResponses_AreCurrent -update-bff-types .` writes it. It runs in the `api` job with every other Go test, on any change under `api/`: a DTO field a route reaches fails there until the file is written again, and the written file lands in the same PR as the Go change. The app job's `svelte-check` then fails on every line that read the old shape, before a browser does.
- **A plain `string` is fixed in Go, not in the app.** Where the app had a union (`'draft' | 'sent' | 'signed' | 'voided'`) and the DTO field was a `string`, the upstream fix is a named Go type with constants, which the generator turns into the same union. This PR did it for the fields the moved reads carry: `client.CareGroup` and `client.Attention`, `portalinvite.Delivery`, `payments.BillingMode`, `payments.ActivePaymentKind` and `payments.PaymentMethod` on the Invoice and Payment, `contracts.Status`, `contracts.ReminderDelivery` and `contracts.RemindWithheld`. A field left a `string` is a `string` in the app too.
- **Nothing changes at runtime.** The types are erased. No schema ships to the browser, no response is parsed twice, and the offline-maybe reads ([ADR-0059](0059-going-offline-is-adopted-for-its-principles-and-the-app-is-offline-maybe-by-launch.md)) and the held reads ([ADR-0078](0078-a-page-visited-before-draws-what-it-last-read-and-reads-again-behind-it.md)) keep the same JSON under the same keys.

## Why the others lose

- **OpenAPI.** The description has to come from somewhere. Written by hand it is a third copy of every DTO, beside the Go struct and the TypeScript one it was meant to replace, and the generator from Go source (annotation comments) is the same third copy in comments. Generated from the types it is what `tsgen` already is, plus a document format and a TypeScript generator nobody here reads. There is one consumer, in the same repository, built and deployed with the BFF; the thing OpenAPI is for, a contract between parties who do not share a build, is not the situation.
- **A tool that reads Go source (tygo and kin).** It sees the text of a struct, not the type the encoder sees, so every rule above (`omitzero`, what `omitempty` keeps under v2, an embedded struct, a nil slice, a text marshaler, the constants of a named string) would be a configuration entry or a guess to verify against `encoding/json/v2` again on each upgrade of the tool. It adds a module dependency for a step that is a few hundred lines of Go with the standard library, and it cannot say no to a type it does not understand. The generator here refuses.
- **A runtime schema at the boundary (zod, valibot).** It is the only option that checks a response the browser actually received, and it costs the most where the cost matters: library bytes on the first load and a parse of every body on a slow connection, on every read the offline-maybe app makes, with a schema per read that is itself a hand-written copy unless it is generated, which is this ADR plus a runtime. It adds code that the 100% coverage gate asks a test for, and it fails in the browser, which is the failure this ADR exists to move. The case a schema alone covers, a deployed app talking to a newer BFF, is the one `versionSkew.ts` already handles for the whole app, not field by field. A schema for one response where the cost is worth it (money a person is about to act on) can still be written at that site and typed from the generated type; this ADR does not forbid it.

## What it does not check

- **A route that declares no body.** None is mounted since [#3847](https://github.com/markgoho/doula-cloud/issues/3847) (see "Every mounted route declares what it answers"); a handler declared with `Bind` is checked at run time by the first test that reaches its `WriteJSON`, where `Respond` and `HandlerOf` are checked by the compiler.
- **`ops/`.** The operator's app at ops.doula.cloud reads its routes as casts: the DTOs sit in `package main` under `api/cmd/ops`, which the generator cannot import ([#3818](https://github.com/markgoho/doula-cloud/issues/3818)).
- **A field the app does not read, and a hand-written interface that is not an alias.** A read that names its own interface is still a cast. The rule from here: a response body is typed from `bff.generated.ts`, and a screen reads a route by its name (`readRoute('GET /api/...', response)`), so the type is the route's.

## The route declares its body (2026-12-20, #3808)

Before this, the list of types the app read was a second list beside the routes. A handler that started encoding another struct passed the drift test, and the app's type was wrong again with nothing failing.

**A handler is built with the type it answers with, and the route table reads the type off the handler.** `staffauth.HandlerOf[T]` and `clientauth.HandlerOf[T]` return an `apierr.Endpoint[T]`, which is an `http.Handler` carrying `T`; `apierr.Respond[T]` and `apierr.Bind[T]` do the same for a handler not built on those two. `GatedRouter` and `idempotency.Router` record each mounted handler's types in the route they already register, so `routes()` returns the table the generator reads, and `BffRoutes` in the generated module maps each `'METHOD /path'` to its body.

- **The compiler checks the common case.** The handler's writer is an `apierr.Reply[T]`, an `http.ResponseWriter` with `w.JSON(status, v T)`. A helper that writes the body takes `apierr.Reply[T]` where it took `http.ResponseWriter`, so a handler that calls `writeContract` with the wrong writer does not compile.
- **The writer checks the rest.** `apierr.WriteJSON` still takes `any`, because refusals and the helpers below the handler pass a plain `http.ResponseWriter`. When that writer is a `Reply`, `WriteJSON` panics on a value that is not one of the route's declared types, so the first test that reaches the line fails; the 100% line gate means every `WriteJSON` call is reached. `apierr.Write` for a refusal goes round the check: an error envelope is every route's.
- **One route, more than one body, is declared.** `.Also(reflect.TypeFor[X]())` names a second body under another status: the 409 that carries the matches on Client create and edit, the contractor's cut of the Invoice list and of a raised Invoice. They are generated too. `apierr.NoBody` marks a route with no body.
- **Middleware keeps the type through `Endpoint.Through(wrap)`.** Calling `wrap(handler)` yields an `http.Handler` and the declaration is lost, which the portal Engagement read and the rate-limited saved-code rotation hit.
- **Rejected: a generic `Route[T]` table in `routes()`.** It would put the type beside the path in one list, and the handler would still write `any`; the same mismatch compiles. The type belongs to what writes the body.
- **Rejected: parsing `WriteJSON` calls from source.** A handler that builds its value through a variable or a helper is invisible to it, which is the case that needs checking.
- **Rejected: `WriteJSON[T any]` for everything now.** About 150 handlers and the helpers below them would move in one change, with no test that can tell a route's type from the type the helper happens to hold. The declaration is per route, adopted as a screen's read moves, and the table shows which routes have not.
- **The drift test moved to `api/`.** `routes()` is in `package main`, which the generator cannot import, so `TestResponses_AreCurrent` builds the table itself and `tools/tsgen/cmd/tsgen` is gone.

## doula-ops reads its bodies the same way (2026-12-20, #3818)

`doula-ops` (ADR-0062) is its own service with its own route table, so it has its own module, `ops/src/lib/bff.generated.ts`, and its own drift test, `TestResponses_AreCurrent` in `api/cmd/ops` (`go test -run TestResponses_AreCurrent -update-ops-types .` there writes it).

- **Its bodies are in `api/internal/opsapi`.** `cmd/ops` is `package main`, which the generator cannot import. Requests, act details and diffs stay beside their handlers; only what a route encodes moved. A method on a moved type became a function.
- **No route is mounted without its type.** `handle` in `cmd/ops/routes.go` takes an `apierr.Endpoint[T]`, every handler is built with `apierr.Respond[T]`, and `withSession` and `withStepUp` carry the declaration through `requireSession` and `requireStepUp` with `Endpoint.Through`. The two 204 routes are `apierr.NoBody` and named in a test; any other route without a body fails it.
- **Types are named bare.** One package feeds the module, so `tsgen.Target.Unprefixed` drops the package name from a type (`PracticeRow`, not `OpsapiPracticeRow`); two types that meet under a name are still refused.
- **The app reads by route name.** `ops/src/lib/bffRoute.ts` is `routeRequest` and `readRoute`, as the app's is, and `act.ts`'s `answer` and `stepUpAnswer` turn a response into an `Outcome` of the route's body. `postAct` takes the request `routeRequest` made, so the verb and the path are the route's.
- **What it found:** the Practice list's deletion standing, a cost line's kind and source and a Feedback issue's state were unions in the app and plain strings in Go (now named string types); a Practice's deletion dates and its founding grant's date are always sent but were nullable in Go (the grant's was a pointer to a zero time when the column was null); the answer to entering a cost line was a `CostLine` whose month was sometimes there (now `EnteredCostLine`); a Practice cost fixture lacked four fields the BFF sends. A log row's `details` was free JSON per action, read through casts (see below).

## A struct can render as a union (2026-12-20, #3825)

The operator log row is one shape per act, and the screen narrows on `action`. `tsgen.Union` names a struct, its tag field and its payload field, and gives one `Variant` (tag, payload type) per member; the generator writes one interface per variant, with the tag as its string and the payload as its type, and `export type LogRow = …` as their union. A variant with no payload, or a struct with no fields, is `Record<string, never>`. `Target.Unions` carries them; the log's is built in `ops_types_test.go` from `opsapi.ActVariants()`.

- **One type is written and declared.** Every act's details is a type in `opsapi` with an `Action()` method, and `recordAct` takes it, so the action stored and the shape stored come from one value; `readLogPage` reads a row back through `DecodeDetails`, which makes a row whose details do not decode a 500, not a screen of casts.
- **Closed sets are named types.** `LogAction`, `SubjectKind`, `StepUpRefusalReason`, `ContactList`, the Feedback `SenderKind`, `stripemode.Mode` (with an explicit `Unset`, `""`) and `outbox.DeadLetterReason` replaced `string` where the app treats the set as closed, so `ACTION_LABELS` and its siblings are `Record`s over the union and a new member fails the app's type check until it has words.

## A type can be given its name (2026-12-20, #3830)

A bare name is the type's own name, and that can say nothing alone: `stripemode.Mode` became `Mode`, `legal.DocumentKey` would be `DocumentKey`, `feedback.Kind` `Kind`. `Target.Names` maps a type to the name it takes in the module (`StripeMode`, `LegalDocumentKey`, `FeedbackKind`). A name is claimed like any other, so a given name another type already has is refused. A module that is not `Unprefixed` has the package in front already and needs none.

- **A log row's `requestedBy` is on the refund's details**, read, never stored, so no other act's row carries it.
- **A stored row from before a field existed** decodes with that field at its zero value, and the screen reads it as the zero (a test in `api/cmd/ops` and a spec in `ops/src/lib/operatorLog.spec.ts`).
- **Two more closed sets are named types:** `legal.DocumentKey` (`terms`, `privacy`; `Document.Key()` returns it and its `Path` is built from it) and `feedback.Kind`.

## A union can be flat (2026-12-20, #3816)

The Client detail's Engagement Contract is `{state, sentAt?, signedAt?, voidedByErasure?}` on the wire, and the app narrows on `state`. A `tsgen.Union` with no `Payload` is flat: the struct's own fields sit beside the tag, and a `Variant` names the ones it carries (`Fields`, always sent in that variant) and the ones it may leave out (`Maybe`); a field no variant names is shared, and one a variant does not name is absent from it. `client.ContractCarries` is the one table of what each state carries, `newEngagementContract` builds the struct from it, and `bffUnions` in `bff_types_test.go` builds the union from it and a `contracts.Status` constant per variant, so a new status fails there until the detail says what it carries.

- **A field is sent only in the state it means something in.** `voidedByErasure` was sent as `false` on every state and is now `omitzero`, sent on a voided Contract only.
- **`omitempty` on a bool is not `omitzero`.** Under `encoding/json/v2` it drops nothing, so `unreadable` on an Activity entry went out on every line; it is `omitzero` now.

## A union can have a variant that is a struct of its own (2026-12-20, #3837)

A flat union cannot say that a variant sends less than the struct it is built on: the fields no variant names are shared by all of them. A `Variant` with a `Type` is that struct's fields beside the tag, in place of `Of`'s, and a union with one is typed: a variant without a `Type` is `Of` itself. The Client detail is one on `standing`: a live or erased record is `DetailResponse`, and a merged one (`merged`, `merged_then_erased`) is `MergedDetailResponse`, `{id, standing, mergedInto}`, which the handler writes with `Endpoint.Also`, as the writer's check needs. An `Also` body that is a variant's struct is not declared a second time (#3846): the union holds it, so the module has one merged type and no wider copy beside it. The app narrows on `standing`, so a field blank on a merged record cannot be read.

## The BFF never sends null (2026-12-20, #3837)

A missing value is left out, never sent as `null`, so a generated `?:` is the whole truth and the app tests for `undefined` alone. The generator refuses what can encode as `null`:

- A pointer field without `omitzero` (or `omitempty`), a pointer body, a list of pointers, a map of pointers, and the `emitnull` format.
- A field of `any` or `jsontext.Value` without `omitzero`. A blank one is left nil, and a stored JSON `null` is made nil where the value is read (`resolveFields`).
- A nil slice or map already encodes as `[]` and `{}` under `encoding/json/v2`, so a list that means "none" is sent as an empty list and needs no tag.

A map or list whose elements are the bare `any` is refused too (#3846). Its elements are a named type, and `Target.Values` says what that type holds: `plans.Answer` is `string | string[] | boolean`, the closed set of what a question's type can answer (a short or long text, a single select, a multi select, a checkbox), and `activitypage.Value` is `unknown`, because an Activity detail's values are the Practice's own. An answer is not typed by its question: which of the three it is depends on the field the key names, and the field is data in the same body, so the app narrows it beside the field's type. `Answers.nonEmpty` still leaves a null answer out.

A request body is not covered: a pointer there says "not given", and the generator reads responses only.

## A route's other bodies are read by route (2026-12-20, #3841)

`readRoute` names a route's primary body only, so the three reads of an `.Also` body (the 409 that carries a Client match, the contractor's cut of the Invoice list) stayed casts under a generated type. The generator now writes `BffAlsoBodies` beside `BffRoutes`, keyed by the same route string, and `readRouteAlso(route, response)` reads one. The key is the route and not the status because a route's other body is not always under another status: the contractor's Invoice list and the raised Invoice answer 200 and 201 like the bodies they stand beside, and differ by who asked. The caller says which it tested.

- **`grep -n "readJson(" app/src` finds nothing outside `readJson.ts`.** `readRoute` and `readRouteAlso` are the only callers; `e2e/` and `scripts/` outside `src/` still import it.
- **The Engagement detail's writes and pages are route-bound:** the Visits page, the Messages page and send (the portal's thread answers with the same types), who is on (attach, attach self, take off), the birth outcome and the portal invite. The Visit's `type`, a Message's `senderType`, an Engagement's `kind` and `status` and its `statusMoves` are named Go types (`visit.Type`, `message.SenderType`, `engagementkind.Kind`, `engagementstatus.Status`) and unions in the app.
- **What it found:** the Visits page's `upcoming` was optional in the app and is always sent; the birth-outcome clear test sent `pregnancyEndedOn: null`, which the BFF never does.

## Every mounted route declares what it answers (2026-12-20, #3847)

`BffRoutes` held only the routes that declared a body, so a fetch to any other route could not name it, and the bulk of the app's remaining path strings were those. The upstream fix is that no route is mounted without a declaration, so the table is the route list and there is no second table and no `unknown`.

- **`apierr.NoBody` is in the table as `void`.** `Endpoint[NoBody].Responses()` used to be empty, so a route that answers nothing looked like a route that declared nothing. It now names `NoBody`, and the generator writes `void`. The internal outbox endpoints, the drain, the site verify probe and the five webhooks (`webhookarrival.Record` keeps the declaration through `Endpoint.Through`) are `NoBody`.
- **`apierr.Blob` is a download, written as the app's `Blob`.** A PDF, a picture, an export file or an attachment answers bytes, which the handler writes itself, so nothing is checked against the type; the declaration is what lets the app name the route and know it is not read as JSON. The birth plan PDF had been declared `NoBody`, which said the opposite.
- **The app cannot read what is not JSON.** `readRoute` takes a `JsonRoute`, the routes whose body is neither `void` nor `Blob`; `routeRequest`, `routePath` and `RouteParameters` take any route.
- **A test fails for a mounted route with no declaration.** `TestRoutes_EveryMountedRouteDeclaresItsBody` (in `api/`, beside the drift test) walks both registries `routes()` returns, merged by route, and lists every route with no declared body. A route mounted without one fails it.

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
