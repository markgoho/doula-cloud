# Build plan: the four tickets that make the claims code fit another state

Written on December 26, 2026 against commit `63d5dee`. It plans four tickets:

- [A Visit is claimed as the payer's own service, not only New York's two (#4532)](https://github.com/markgoho/doula-cloud/issues/4532)
- [A Claim line for a payer that pays by 15 minutes says how many units the Visit was (#4529)](https://github.com/markgoho/doula-cloud/issues/4529)
- [A birth is claimed under the code for the kind of birth it was, not the first code in the list (#4530)](https://github.com/markgoho/doula-cloud/issues/4530)
- [The claim check counts every kind of limit in the rates file, so a payer that has one can get a Claim (#4531)](https://github.com/markgoho/doula-cloud/issues/4531)

**This is a plan and not a go-ahead.** The founder's decision on [#4536](https://github.com/markgoho/doula-cloud/issues/4536) stops building in this lane until New York has a paid Claim and an outside Practice asks. Whether these four are an exception is the founder's to say.

## Can they be built before a state is picked?

Partly. Each ticket has a half that is only code and a half that needs a state's own source.

| Ticket | Needs no state | Needs a state's source |
|---|---|---|
| #4532 | The rates file says which service a Visit bills as, and the draft, the check and the words read it from there | The mapping for each state. For Connecticut, Louisiana, Michigan and Minnesota it is plain: one service for visits, one for births |
| #4529 | Units come from the service's unit, the Visit's length and a rounding rule. A payer with no rule stated gets no Claim | How each of 17 states rounds part of 15 minutes |
| #4530 | A person records the kind of birth, and the line takes the matching code | What each code means for a doula's line, in six states |
| #4531 | One count that takes a period, a set of services and what is added up | Whether a dollar limit adds what was expected or what was paid, in three states |

**Which states need which:**

| States | Tickets needed before a Visit there can go on a Claim |
|---|---|
| Connecticut, Louisiana, Michigan, Minnesota | #4532 only |
| Arkansas, Nevada, Oklahoma | #4532 and #4530 |
| Arizona, Colorado, Delaware, Kansas, New Hampshire, New Mexico, Ohio, Utah, Washington | #4532, #4529 and #4531 |
| Maryland, Montana, South Dakota | The same three, with a shared limit or a dollar limit |
| Massachusetts, Missouri, Oregon, Pennsylvania | #4532 and #4531. Missouri needs #4529 for long labor |
| California, Rhode Island | #4532, #4530 and #4531 |
| District of Columbia, Illinois, New Jersey, Virginia | All four |

No ticket here is enough alone. A payer also needs a clearinghouse id, places of service, diagnosis codes and who is billed first in the file, and those come with the state (`Billable`, `api/internal/payerrates/claimsfacts.go:358`). Michigan has a gap beyond the four: other insurance goes first there ([Michigan 5](michigan/5-differs-from-new-york.md), item 4).

## The order

1. **#4532 first.** The other three read the service it finds.
2. **#4529.** It gives a line its units, which #4531 adds up.
3. **#4530.** It gives #4532 the fact that Arkansas, California and Oklahoma need. It can run beside #4529, but both change `newLine`, so one after the other is simpler.
4. **#4531 last.**

One pull request each. #4531 is better as two: periods and units first, then shared and dollar limits.

## What is true of all four

- **New York must not change.** Before the first ticket, add one test that drafts, checks and sends a New York fee-for-service Claim and one to a plan, with a visit before the birth, the birth and a visit after it, and compares every stored field of each line. Each pull request keeps it passing with no edit.
- **No second state can be reached by a Practice.** No payer outside New York has a clearinghouse id, so the new paths are tested with payers built inside the tests, not with entries in `rates.json`.
- **A change to `rates.json` is a change in three places.** It is copied byte for byte into `app/` and `site/` by `bun run --cwd app sync-payer-rates`, and tests compare them. The Go parser refuses a member it does not know, so the struct changes first.
- **The rules inventory follows.** `rules.json` lists every number, code and refusal in the claims packages and pins the facts. A new `Reason…`, `Code…` or `Msg…` fails `TestEveryValueAndRefusalInTheClaimsCodeIsListed` until it is there. Then run `bun scripts/claims-rules.ts`.
- **A plan follows its program.** A Managed Care plan's services, codes and limits must equal its state program's (`claimsfacts.go:733`). A new fact on a service has to be compared there too.

## 1. #4532: the payer's own service

**Today.** `settle` (`api/internal/claim/service.go:36`) names `perinatal` or `birth` before the payer is known. `newLine` (`draft.go:98`) looks that id up in the payer. `ClaimServices` (`claimsfacts.go:352`) holds the same two names for `Billable`. `serviceWords` (`check.go:65`) holds the words for them. `view.go` and `departed.go` compare with `birth` to decide on the birth attestation.

**The change.** Split what a Visit was from what the payer calls it.

- `settle` returns what the record says: **before the birth, the birth, or after it** (`visit.Type`, which it has already worked out). It names no service.
- Each payer in the rates file gets a `bills` list. An entry has the kind of Visit, the service id, and a source:

```json
"bills": [
  { "visit": "prenatal", "service": "perinatal", "source": "https://…" },
  { "visit": "birth", "service": "birth", "source": "https://…" },
  { "visit": "postpartum", "service": "perinatal", "source": "https://…" }
]
```

- Where the choice needs a fact DoulaCloud does not hold, the entry has `needs` in place of `service`: a first visit or an intake, a long visit, a group session, the kind of birth, a package, a loss. The draft gives the Doula that reason and no line.
- `newLine` takes the service from the list. `ServiceID` stays on the line as the payer's own id, so stored New York lines keep `perinatal` and `birth` and there is no migration.
- Every `== serviceBirth` becomes a question about the kind of Visit. The line needs to carry it: a new column `claim_lines.visit_type`, filled for new lines and for old ones from the service id.
- `Billable` asks that each of the three kinds has an entry with a service that has a code, in place of `ClaimServices`.
- The words for a limit come from the service. Add `says` to a service in the file ("perinatal visit"), and drop `serviceWords`.
- A service of unit `payment` (an incentive, a loss payment) can never be in `bills`. The parser refuses it.

**What decides a service, and what the first version covers.** Before or after the birth is known today, so Colorado, Delaware, Kansas, Maryland, Montana, Pennsylvania and Rhode Island map in full. A first visit can be counted from the Engagement's Visits, but only the ones in DoulaCloud, so California, New Jersey, Virginia and Washington get `needs` until a source says a first visit is per doula or per Client. The rest get `needs` and a ticket each, as #4532 asks.

**Tests.** A table over every payer with rates and three kinds of Visit, expecting the service or the reason. The existing `claimsfacts_test.go`, `limits_test.go` and `claimcharge` tests that name the two ids move to the list.

**Guardrails.** `sentVersion` and `checkVisit` re-derive a line and flag `CodeVisitChanged` by service id. Both must use the payer on the line. The new column needs an entry in `internal/client`'s data map and a safety note in `db/migrations/safety/`.

## 2. #4529: units from the length of the Visit

**Today.** `newLine` sets `Units: 1`. The amounts already multiply by units (`price`, `live.go`). `superbill.UnitsFromMinutes` turns minutes into whole 15-minute units for T1032 only.

**The change.**

- A service of unit `15-minute` gets a `rounding` fact: `whole` (only full 15 minutes count), `nearest` (8 minutes or more make a unit), or `up` (any part counts), with a source. Where the state does not say, `rounding` is `{"notStated": true}`, and that service gets no Claim.
- One function in `payerrates`, `UnitsFor(service, minutes)`, returns the units or a reason. `newLine` uses it. The Superbill can move to it later, since its rule is `whole`.
- Every other unit is 1 for one line, stated in one table: `visit`, `birth`, `session`, `contact`. `package` and `payment` have none, because a Visit is not either.
- A Visit with no length gets the reason that asks for it (`ReasonNoLength`, which only births use today). One too short for a unit gets a new reason.
- `checkVisit` compares units as well, so a Visit whose length changed after the draft is flagged. Today it compares neither units nor the code.
- The least and the most minutes in one Visit stay limits. Units above the most a payer takes for a day are #4531's.

**What it waits for.** The rule for 17 states. The table can ship with every one `notStated` and be filled for the picked state alone, which would leave #4529's first acceptance box open. **Recommendation:** split that box into its own ticket, so the code can close and each state's rule comes with the state.

**Tests.** 7, 8, 14, 15, 22, 23 and 60 minutes under each rule. A fixture payer with no rule gets no Claim. Expected amount and charge at 4 units.

## 3. #4530: the code for the kind of birth

**Today.** No fact in DoulaCloud says how a baby was born. `ProcedureCode` is `service.Codes[0]`. `LineEdit` (`correct.go:371`) cannot change a code.

**The change.**

- **The fact.** `engagements.birth_kind`: `vaginal`, `cesarean`, `vbac` or `cesarean_after_trial`, empty until someone says. It belongs beside `pregnancy_ended_on`. Recording, changing or clearing it writes an Activity entry with who and when. It is health information, so it goes in the Client's data map, the Practice's export and the erase.
- **When it is asked.** Only where the payer on the day of the birth has more than one code or service for a birth. So no New York Practice sees it. The question follows the GOV.UK pattern for a radio question and is asked on the Claim, where the need shows.
- **The file.** A service's code can say what kind of birth it is for: `"codes": [{"code": "59409", "birth": "vaginal"}, …]`. That changes the shape of `codes` for every payer in three copies of the file, so the smaller form is better: a `codeFor` map on the six services, with `codes` left as it is.
- **The line.** `newLine` takes the matching code. With no kind recorded, the Claim says what is missing.
- **A change later.** `checkVisit` compares the code too, so a draft follows a change, and a sent Claim can be corrected to it. `LineEdit` stays without a free code: a person changes the kind of birth, and the code follows.
- `rules.json`, "Our own choices": the line that says the first code is billed comes out.

**What it waits for.** What the six states mean by each code on a doula's line, and whether twins or a birth with no code for its kind (Rhode Island has two codes for four kinds) go under another. This is the only one of the four with a new screen, so its design has to be seen by the founder before it is built.

**Guardrails.** A new write route under an Engagement needs its line in `write_gate_guardrail_test.go`, its title in `internal/activity/titles.go`, and its words checked by the copy specs.

## 4. #4531: count every kind of limit

**Today.** `countBefore` (`check.go:380`) counts lines, not units, of one service, in one pregnancy or one day. `uncounted` keeps every payer with another kind out.

**The change.** One query with three inputs:

| Input | Values |
|---|---|
| Period | a pregnancy, a day, a calendar year, any run of N days or months, a run from the first claim |
| Services | one id, or the ids of a shared limit |
| Added up | lines, units, or cents |

- A run of N months looks at both sides of the date of service: a line breaks the limit when any window of that length that holds it goes over. With few lines for one Client, load them and work it out in Go. A pure function is easier to test than SQL.
- `startsAt` is used by no state. **Recommendation:** take it out of the model, which #4531 allows.
- A shared limit reads `payer.Pools`. A plan is held to its program's.
- The words name the limit, the number this one is, and that care billed by another Practice counts too and DoulaCloud cannot see it.
- `uncounted` shrinks to what is still not taught, and `Billable` stops refusing pools in the same pull request that counts them, never before.

**What it waits for.** The dollar limits of Massachusetts, Rhode Island and South Dakota: expected or paid, with a source. **Recommendation:** leave dollars refused in the first pull request.

**Tests.** The run of months at its edges: the same day N months later, the end of February, and a line added between two others. `TestBillable…` in `limits_test.go` lists each kind as counted or refused.

## Size

| Ticket | Packages | New screen | Migration |
|---|---|---|---|
| #4532 | claim, payerrates, claimcharge, client (data map); two copies of the rates file | No. Claim charges shows the payer's own names | One column |
| #4529 | claim, payerrates, superbill (later) | No | None |
| #4530 | claim, payerrates, engagement, activity, client, export, app | **Yes** | One column |
| #4531 | claim, payerrates | No. New words on the check | None |

## Recommendation

**Keep the hold on all four.**

- They change nothing for New York, the only state DoulaCloud can bill, and they change the code New York's first real Claim is about to go through. That Claim has not been paid yet.
- The picked state may need only one of them. The four states with the simplest rules need #4532 and nothing else.
- Half of #4529, #4530 and #4531 is reading other states' rules, and most of that would be for states nobody has asked for.
- Before launch, a change to the schema is cheap. That is the best reason to build now, and it is small here: two new columns, both empty for New York, can be added later without touching an old row's meaning.

**If one is built early, it should be #4532.** Every other state needs it, it needs no new source for the simplest four, it has no screen, and it takes New York's names out of the code.
