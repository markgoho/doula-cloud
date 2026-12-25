# Persona walk: a blind walker and a sighted evaluator

The recipe the main session follows to walk one persona through the running local stack. Two agents share the work ([#2352](https://github.com/markgoho/doula-cloud/issues/2352)):

- **The walker** uses the browser only: `persona-walker` (`.claude/agents/persona-walker.md`), given the brief below. Its tools are the Claude in Chrome tools and never the chrome-devtools server (the founder, 2026-12-10; the definition changed 2026-12-11). It cannot read the code, the journey maps or the test plans, so it finds its way by the screen alone, as the persona would. It returns a raw act log with a timing it measured and a screenshot for every act.
- **`walk-evaluator`** (`.claude/agents/walk-evaluator.md`) has the repo. It turns the act log into a friction log in the format of [`docs/simulation/README.md`](../simulation/README.md).

The split is the point. A walker that has read `app/src` or a test plan already knows where the button is, and every walk it takes is contaminated without anyone seeing it. The brief below is the walker's whole knowledge, so it is built to carry what the persona knows and nothing the code says.

A persona's skill and patience live in what her brief says she does, never in a cheaper model: both agents run on Opus, and the model is passed on each spawn. The output is heuristic evaluation, never user research ([`docs/personas/README.md`](../personas/README.md)).

## 1. Start the stack

Start `dev:full` from the worktree as [`docs/testing/walk-a-screen-locally.md`](../testing/walk-a-screen-locally.md) says, in the background. Note the dev origin and the sandbox mailbox URL it prints. Put `SEED_DEMO=0` in front for a persona whose journey starts from an empty product (Maya Okonkwo, Gwen Abara and Tasha Bell sign up cold); leave the seed on for anyone who works inside Rooted Birth Collective, and take her account from that doc's table.

A Client persona signs in to the portal by magic link, so her brief gives `/portal/login` as the start URL and the mailbox URL, and she asks for the link and follows it herself. Of the three, only Camille Boyd has a seeded account. Hannah Sorensen and Nadia Haddad each need a Practice that has added her as a Client first. Make that with a scenario below, and give her only her email, never a link lifted from the seed's output.

**Build the starting state with `seed:scenario`, never by hand.** Once `dev:full` is up, run

```sh
bun run --cwd app seed:scenario <name> [flags]
```

It builds the state through the BFF and the Auth emulator, so the audit rows are the product's own, in about a second. It prints the sign-in URL, who to sign in as, the URL the walk starts on, and the path of a file under `.seed-scenario/` at the worktree root that holds every account's email and password and the Owner's session. Read the walker's email and password from that file; nothing secret is printed. With no name, or one it does not know, it lists the scenarios and exits nonzero. A scenario on Rooted Birth Collective changes the seeded Practice, so run it once per `dev:full` start; different ones can follow each other on one start, in any order; one on Maya's solo Practice signs up a new Practice each time and can run again.

| Scenario | What it builds | Walks it starts |
| --- | --- | --- |
| `connect-ready` | A fresh solo Practice (Maya, Owner, Admin and Doula) with its own website declared and Stripe not connected, so **Getting paid** shows **Connect Stripe**; Nadia Haddad with a signed Contract. `--no-client` leaves Nadia out | [connect-onboarding.md](../test-plans/connect-onboarding.md), solo-birth-doula stage 7 |
| `fresh-practice` | A solo Practice a signup made just now, its email verified, with nothing in it | evaluator-doula stage 6, solo-birth-doula's second Practice |
| `first-time-client` | Hannah Sorensen at Maya's Practice: birth work with Maya as Doula, a portal invitation in the mailbox, a Birth Plan saved three times (three answers, one changed, one save that changed nothing) | first-time-client |
| `loss-client` | Nadia Haddad at Maya's Practice before her loss: signed Contract, Birth Plan, two past Visits and one booked, a message; Rana Saleh with a loss recorded and no Birth Plan. `--after-loss` goes on to Nadia's loss, a condolence message and her Contract voided | loss-client |
| `doula-invited` | Rooted with a pending Invitation for a new employed Doula, to accept from the mailbox | employed-doula stage 1 |
| `admin-invited` | Rooted with a pending Invitation for a new employed Admin who is not a Doula, to accept from the mailbox | non-doula-admin stage 1 |
| `contractor-second-practice` | Rooted, plus Ridgeline Doulas inviting Lena Vasquez as a contractor; at Rooted, Adaeze Nwosu's birth with no Doula and three Birth Plan answers, ready for an Offer, and Lena's seeded fee recorded as paid | contractor-doula |
| `returning-postpartum-client` | Rooted, with Camille Boyd's birth care complete and started months ago, and a second Camille Boyd at the same address with postpartum work, a started Birth Plan, a Draft Contract and a portal invitation | returning-postpartum-client |

The list the command prints also holds the scenarios that build one screen's state rather than a persona's start: `visit-requests-one-doula`, `visit-requests-many-doulas`, `unseen-screens`, `on-call-busy`, `on-call-one-doula` and `on-call-quiet`. Three more hold the same solo Practice at work, for Help's pictures (#4663): `solo-practice`, `two-factor-owner` (Maya has two-factor authentication on, so she enters with the session in the file) and `card-payments` (connected to Stripe, with no call to Stripe). `bun run --cwd app seed:check` runs every one of them on a stack of its own, and CI's `seed` job runs that. It stops the stack at this worktree's port offset first, so do not run it beside a `dev:full` you want to keep.

practice-owner walks the seeded Rooted Birth Collective as it is, so `seed:demo` (run by `dev:full`) is its starting state.

Record `git rev-parse HEAD`: the evaluator needs the walked SHA.

## 2. Choose the conditions profile

One profile per walk, held for the whole walk, and named in the walker's brief and in the log header. Default is the first row of each.

| Condition | Values | How |
| --- | --- | --- |
| Viewport | 320x640 (ADR-0024's floor), 390x844, the tab's own width | a narrow width is a same-origin iframe of that size in the walker's own tab, added with `javascript_tool` (`.impeccable/rubrics/grader-brief.md` gives the recipe); the window is never resized |
| Network | none, no signal partway (ADR-0059) | the walker does not set it; the orchestrator gathers a refused read and no signal for the evidence pack by wrapping `window.fetch` in the page |
| Input | pointer, keyboard only, screen reader (the accessibility tree only) | stated in the brief; the walker keeps to it |
| Display | none | reduced motion and forced colors cannot be set in this browser, so a walk does not carry them; a grader judges them from source |

Choose from what the persona file says about her, and quote the line that settles it: Maya "is on call. Anything that needs a laptop and twenty quiet minutes will not get done" is a phone walk. A walk's timings take the 1 s and 10 s bands, and are compared only with a walk under the same profile.

Timezone is not a condition a walk can set, so the walking browser reports the machine's zone, UTC on the dev box. A value the product pre-fills from the browser's timezone, such as the one on `/signup/where`, is the harness's zone, not the persona's. The evaluator records it and never grades it.

## 3. Build the brief

Run each of these and paste its output into the brief under its own heading. `<slug>` is the persona's file slug.

- **Who you are**, the persona file without its `Watch for` section, which by rule holds the claims about the code:

  ```sh
  sed '/^## Watch for/,$d' docs/personas/<slug>.md
  ```

- **Your words**, the journey map's Words table:

  ```sh
  sed -n '/^## Words/,/^## Stages/p' docs/journeys/<slug>.md
  ```

- **Your stages**, each stage's heading and its Thinking line, and nothing else from the map. Steps, Budget, Pain points and the moment of truth are what the walk is checking, so they stay out:

  ```sh
  sed -n -E '/^### Stage/p; s/^(\*\*Thinking\*\*: .*) \*\*Pain points\*\*.*/\1/p' docs/journeys/<slug>.md
  ```

  Count the stages printed against the map's `### Stage` headings; a Thinking line written differently does not print, and is added by hand.

Then add, in plain lines: the persona slug, which names her shots; the start URL on the dev origin; her email and the password `demo-password-local-only` when she has an account; the sandbox mailbox URL; the conditions profile; the stages to walk, by number, all or a named few, so any stage printed above and not named is outside her brief; any limit her persona states on her patience; and the shots directory, an absolute path in the scratchpad.

Read the finished brief once for anything the persona would not know: a route other than her start URL, a button's name, a step. Take it out.

## 4. Walk, then evaluate

1. Spawn the walker with the brief, `model: "opus"`. Up to three walks run at once on one stack, each persona signed in on its own loopback origin: start the stack with `EXTRA_EXPECTED_ORIGINS` set to the extra origins (`docs/environment.md`), give each walker an origin of its own (`127.0.0.1`, or `<name>.localhost` for each further persona) as its start origin, and leave `localhost` to the session the graders use.
2. Save its final message to `<scratchpad>/<slug>-acts.md`.
3. Spawn `walk-evaluator` with `model: "opus"`, naming: the act log, the shots directory, the slug, the conditions profile, the walked SHA, and the output file. A walk that is part of a simulation run writes to `docs/simulation/runs/<run-id>/<slug>.md`, and the evaluator copies each shot it cites into that run's `shots/` as `<slug>-<entry-id>.png`; any other walk writes to the scratchpad and cites the walker's `<slug>-act-<n>.png` as it is.
4. Close the walker's pages, and stop the stack once the last walk on it has ended.

The walk is admissible when the evaluator reports zero `u` entries. A `u` is a harness failure, so fix the capture before walking again rather than writing around it. Turning entries into filed issues is [`docs/simulation/findings.md`](../simulation/findings.md)'s pass, after the walk.
