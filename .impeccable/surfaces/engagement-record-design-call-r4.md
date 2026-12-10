# Engagement record (#3022): design call for arrangement B, 2026-12-07

The founder chose arrangement B on 2026-12-07: the sections as a named list on the left, each line with its Phosphor `light` icon, its name and its state in a few words, and the picked section open in a pane on the right. The header stays as it is, and so do the tokens and components. This reverses ADR-0018's 2026-11-07 "Jump to" amendment, and the founder accepted that. One Opus agent wrote this from #3022, the rubric, r1–r3, ADR-0018/0024, DESIGN.md, the brief, `RecordDetail.svelte`, `EngagementScreen.svelte` at `record-rebuild-3022`, the sketch `record-list-icons.html` and `record-full.png`.

Calls r1–r3 settled stand wherever B leaves them alone: section contents, the per-phase order, the width rule inside a section, Message the Client opening the compose, the Visits groups, Back links that name their destination, the Activity kinds in `?activity=`, void as a secondary act. Heights are **estimates**. Arithmetic: `record-full.png` is 1280 CSS px wide, drawn at 686 px, so the scale is ×1.866. "Jump to" sits at 212 → **≈395**, against r3's measured **382**. The top bar wraps to two rows at 1280, and the Pilot strip adds about 47 px. The build reports the real figures.

## 1. The lines

**Set**, from `sectionOrder.ts` (per-phase order unchanged), plus one change:

| Reader | Lines |
|---|---|
| Doula (Priya), contractor (Lena) | On call, Birth outcome, Birth Plan, Visits, Messages, Care Plan, Contract, Invoices, Activity, Details = **10** (`isOffersVisible` is false: `EngagementScreen.svelte:1181`. `hasDoulaFees` is false for anyone but an Owner or Admin: `engagementDetail.ts:87`. `startNote` is Owner/Admin only: `:111`) |
| Owner/Admin, typical (Renata on Camille) | + Offers = **11** |
| Owner/Admin, worst (a birth past its due date, a Doula fee, a start note) | + Offers, Doula fees, Note when work started = **13** today |

On call is one line in every phase: the on-call-ended line after an outcome (`sectionOrder.ts:141`) is the same line with ended words. Details becomes a line and a section. It is drawn **once**, last, after Activity (r2 6d: "Details close the page after it").

**Change: "Note when work started" merges into Details**, as a block after its Created row: "Note when work started", the text, then "Written by … on …". It is the record of how the work began, which sits with Created, and it is Owner/Admin only. That takes the worst case to **12**. `sectionOrder.ts` drops `'Note when work started'` and `hasStartNote`, and appends `'Details'` after `'Activity'`.

**Count at 1280×800, with 44px lines:** the list starts where "Jump to" does today (382 measured). 800 − 382 = 418 px, which is **9 lines**. Priya's 10 come to 382 + 440 = 822, Camille-for-Renata's 11 to 866, and the worst 12 to 910. **None of them fits**, not even the sketch's own case.

**Decision, density: a 2rem (32px) line where the list sits beside the pane, and 44px where the list is the page.**
- Each line is one row: a 20px icon, the name, and the state after it. Its block size is `2rem`, the 24.8px body line with `--space-1` padding. The target is the whole line, at least 24px (WCAG 2.2 AA, 2.5.8), the same floor "Jump to" used for the same reason: ten sections had to fit on the first screen (`RecordDetail.svelte:653-660`, `--target-min-aa`). Lines touch one another, and a 1px `--color-outline-variant` rule sits inside each line's box.
- Wide: 10 → 382 + 320 = **702**. 11 → **734**. 12 → **766**. Every reader's whole list is on the first screen, with 34px to spare in the worst case.
- A state wider than its slot wraps under the name, which adds 25px. The list is `22rem` so the states below fit on one line. The build reports any line that wraps on Camille, Imani and Grace.
- Narrow (the list is the page): `--hit-target-min` (44px) lines. A thumb in a corridor, and room to spare.
- No grouping. A group label costs a line and tells a reader nothing the order does not already say.

## 2. Each line's state words

Every value comes from a read the page already makes on mount (`EngagementScreen.svelte:2575-2592`). **No new BFF field.** Loading: the state slot draws `RecordDetail`'s `value-placeholder` bar with sample words (`:599-623`, `data-words`), inside a line of fixed block size, so nothing moves when the words land. Failed: "Could not be read", with no tone (T10).

| Line | Words (examples) | Source | Loading | Empty |
|---|---|---|---|---|
| On call | "Nobody tonight" · "Priya Raman tonight" · "Starts Dec 7" · "No Doula yet" · ended: "Ended Nov 30" / "No on-call days" | `onCallFact` (`:1438`), which reads `detail.tonight` on first paint and then `onCall.tonight`; ended from `onCallEndedLine` (`:2188`) | none: `detail.tonight` comes with the Engagement read | "No on-call days" |
| Birth outcome | "Live birth, Nov 30" · "Not recorded" | `birthOutcome.birthOutcome`, `pregnancyEndedOn` (Engagement read) | none | "Not recorded" |
| Birth Plan | "4 of 6 answered" · "Complete" | `planProgress(instance.fields, instance.answers)` (`planInstance.ts:210`), with "questions" dropped, on `planState.birth_plan` | bar "4 of 6 answered" | "Not started" (`detail.hasBirthPlan`). Postpartum: "Not for postpartum care". After an outcome: "Not needed now" (the two `NO_BIRTH_PLAN_*`, `:445`) |
| Visits | "Next Fri Dec 11, 11:00am" · "Last Mon Nov 23" | `nextVisit`, then `lastVisit` (`:625`, `:1649`, the BFF's own `next`/`last`) | bar | "None yet" (`detail.hasVisits` false, known on first paint) |
| Messages | "Unanswered since Friday" · "Answered" | `unansweredSince(messages)` (`:1550`). The line gives the day, and the clock stays in the section | bar | "None yet" |
| Care Plan | "2 of 3 answered" | `planProgress` on `planState.care_plan` | bar | "Not started" |
| Contract | "Signed Oct 12" · "Sent Oct 5, not signed" · "Draft, not sent" · "Void requested" · "Voided" | `contract.status` and the signed and sent events `ContractStatus.svelte:378` reads | bar | "None yet" |
| Invoices | "$750.00 owed, due Dec 21" · "$400.00 overdue since Nov 1" · "Nothing owed". Contractor: "1 open, due Nov 29" | `owed` (`:1030`), through `owedFact`'s words (`:1496`); contractor from `contractorOpen` (`:1531`) | bar | "Nothing owed". Before a signed Contract: "After the Contract is signed" (r2 D8) |
| Offers | "1 open, sent Nov 10" · "None open" | `offerStateLine` (`OfferSection.svelte:254`), lifted | bar (waits on the roster) | "None open" |
| Doula fees | "Nothing paid yet" · "1 of 2 paid" · "All paid" | `feeStateLine` (`DoulaFeeSection.svelte:70`), lifted | bar | — (the line is drawn only when a fee exists) |
| Activity | "10 minutes ago" | the newest entry's When on page 1 of `activity` (ADR-0022 relative words) | bar | "Nothing yet" |
| Details | "Portal: Accepted" · "Portal: not invited" | `portalInviteSummaryText` (`:1372`), shortened | none | — |

**Lines with no served fact today: none.** Three sets of words are computed inside child components today: Offers, Doula fees, and the Contract's signed and sent days. They move into one pure module, `sectionLines.ts`, which both the line and the section's state line read, so the two cannot disagree.

**Lines that need someone to act** (DESIGN.md:205, :213):
- **Amber** (`warning` `Badge`, with its triangle icon and words): On call "Nobody tonight", Messages "Unanswered since …", Contract "Draft, not sent" and "Void requested" (the Contracts list's amber, DESIGN.md:343).
- **Red** (`error` `Badge`, `warning-circle`): Invoices overdue.
- Everything else is plain muted text, including owed but not yet due, which stays neutral (#2891).

The Badge is the "more than color" cue: its own icon and its own words, an existing component. That makes it a status badge, which the brief already allows an icon on. It is not a new icon beside a fact.
- **Settled conflict:** rubric 1c' and 8g say "loud only in the header". #3022's AC ("a line that needs someone to act is told apart … in the hue DESIGN.md gives") is the founder's newer decision, and his sketch draws "Nobody tonight" amber (`.cur.act`). The header Badge stays (the header is unchanged), so 8g's exemption grows to the line (a rubric amendment, §12).

## 3. The facts column, Details, the phone

- **No facts column.** T2's eight are all on the first screen at 1280 with no action. Phase, due date with weeks, and the Doulas are in the header's status line (unchanged). On call tonight, the next Visit, the Contract, Owed and Unanswered are on the On call, Visits, Contract, Invoices and Messages lines. Each line is the link to its section, which is what 6a's links were. `facts`, `factsRows` and the aside go.
- **Details is a section in the pane**, drawn once. It holds its rows (Care with Change, Email `mailto:`, Home address, Portal invite with Send, Created, Note when work started), then "Change the due date" / "Give the due date", "Change the care phase", "Put on or take off a Doula" (`detailActs`, `:1388`), then "View Client" and "Add Camille's details". Every form opens in place as today. The `details` drawn twice, `shownDetails` and `trackShownDetails` all go: with one copy there is nothing to swap.
- **Cost:** "Change the due date" and "Change the care phase" were 1 action at 1280 (the aside was on the first screen) and become 2 (the Details line, then the act). Neither is a rubric job, but this is where B adds an action.
- **Phone (a contradiction, item F1):** a `tel:` link cannot sit inside a nav line. #3006 asks that it be on the 375×740 first screen. The founder said "header unchanged".
  - **Recommendation:** the header's actions gain a second outline link after "Message the Client". Its visible words are the number, "(585) 555-0142". Its accessible name is "Call Camille Boyd, (585) 555-0142", the name `phoneFact` already gives (`:1570`). It has no icon, because `phone-call` is the On call line's. It is drawn only when a number is on file. With none, or with her record erased, it is absent, and Details' "Add Camille's details" is the way in.
  - r3 E4 gave three reasons against the header. Each, under B:
    - **8h:** the 375 first screen was Message, Jump to and the facts (3). It becomes Message, Call and the list (3), because the facts group is gone.
    - **T9:** its formula counts "the header's moves", so Birth Plan's stop is +1 and inside the rule.
    - **"The status line holds no control":** the link goes in `actions`, not `statusLine`.
  - The two links wrap to two rows at 375 (≈ +52px). The list then starts at about 430, and the Birth Plan line, second in the on-call order, sits at about 520 (T1, 8b).
  - **If no:** the number becomes the Details line's state (the sketch's choice). Calling is then 2 actions at both widths (Details line, then the number). That is 1 more than today's 1280, and #3006's 375 AC stays unmet. The record says so on #3006.

## 4. The address

**A hash, read from `page.url.hash`.**
- Every existing link keeps working unchanged: `#visit-<id>` (Schedule, `ScheduleScreen.svelte:559`), `#invoice-<id>` (`InvoicesScreen.svelte:587`), `#contract-<id>` and `#void-request-<id>` (`ContractsScreen.svelte:673`, `:681`, and the email in `api/internal/staffnotice/staffnotice.go:219`), `#on-call` (`OnCallScreen.svelte:458`, the cover flow `:90`), `#offers` (`practices/[practiceId]/+page.svelte:274`), `#birth-plan` (`birth-plan/+page.svelte:30`), `#messages`, `#add-visit`, `?activity=…#activity`, `#details`.
- A query parameter or a child route would change every one of those hrefs, the email among them, and a child route would remount the screen.

**Resolver.** `sectionAddress.ts` is pure and tested. It maps a hash to a section id with a prefix table, never a DOM lookup, because rows load late and sit behind caps:

| Hash prefix | Section |
|---|---|
| `visit-`, `add-visit` | `visits` |
| `invoice-` | `invoices` |
| `contract-`, `void-request-` | `contract` |
| `details` | `details` |
| any section id | that section |

An unknown hash counts as bare. The open section is derived synchronously from the URL, so it is already open on first render. `landOnRow`, `landOnSection` (`:2596`) and the RecordDetail #2508 re-scroll then run against a drawn section, as today.

**Mounted.** Every section renders as today, and the shown one is chosen by CSS (§5). A half-typed form, loaded pages, `expandedPlans` and the compose all survive a switch.
- Closed sections take `hidden="until-found"`. That still hides them from the accessibility tree, and it lets find-in-page reach a closed section: `beforematch` pushes its hash.
- Where `until-found` is not supported it behaves as `hidden`.

**Back.**
- A line is a plain `<a href="#visits">`. A pick pushes an entry, so the browser's Back returns to the previous section, or to the bare list.
- "← Clients" still goes to the list: `ListBack.go` already sends a moved address to the list by `goto` rather than `history.back()` (`listOrigin.svelte.ts:52-70`). That is today's "Jump to" case.
- `handleMessageTheClient` (`:1127`) prevents the default today, so it also has to set `#messages` (`goto('#messages', { keepFocus, noScroll })`) before it raises `composeRequest`.
- In-section links become section switches with their own focus: "Put another Doula on this birth" and "Put a Doula on" → `#details` (`:4165`, `:4370`), "Record what happened" → `#birth-outcome` (`:2989`), Birth outcome's `reopenHref` → `#details`, and the "Last Visit" `#visit-<id>` link, which stays inside Visits.

**No script:** the Staff app renders nothing without script (`app/src/routes/+layout.ts:6`, `ssr = false`), so there is no no-script page to keep. What holds instead, at the least power: every line is a real link whose href is the address. Open in new tab, copy link and middle-click all work, and with the pick handler failing the browser's own hash navigation still opens the section, because the pane reads the URL and not the click.

**Bare address:**
- One DOM serves both widths. `data-open` sits on the section the hash names, or else on the phase's first (`orderedHeadings[0]`). `data-picked` sits on the wrapper only when the hash names a section.
- **Wide** (container ≥ 60rem): the list, plus the section with `data-open`.
- **Narrow:** without `data-picked`, the pane is `display: none` and the list is the page. With it, the list is `display: none` and the section shows.
- A container query decides wide or narrow (ADR-0024), never script reading the window.
- **`aria-current="location"`:** on the picked line always. On a bare address it goes on the first line only while the pane is displayed. That is read from the pane's own computed `display` in a `ResizeObserver`, the `trackShownDetails` precedent (`RecordDetail.svelte:242-258`): the container query decided it, and script only reads the result.

**Focus:**
- On a pick (a line activated, or an in-section switch), focus goes to the opened section's `h2` (`tabindex="-1"`, `preventScroll`), then:
  - wide: `scrollIntoView` only if the heading is above the viewport;
  - narrow: the back control is scrolled to the top.
- No focus move on bare arrival.
- On a deep link, today's landing behaviors run as now: a row for `visit-`/`invoice-`, the Contract heading for `contract-`/`void-request-`.

## 5. Narrow (below the two-column floor)

- **Floor: a 60rem container**, from the content:
  - the list's `22rem` (states on one line, §1);
  - the gap (`--space-8`, about 2.5rem at this width);
  - the pane's least, **34rem**: `--measure` (65ch of Hanken at 16px ≈ 540px), the width the state lines, the thread, Notices and forms are built to read at.
  - 22 + 2.5 + 34 ≈ 58.5, rounded up to 60rem (960px), so a long Contract state line does not wrap twice at the floor. At a 1024 window the container is about 61rem: two columns, with the pane at about 36rem and its tables as records.
  - `floor.svelte.spec.ts`'s `templates/RecordDetail.svelte#1` criterion is rewritten with this reason.
- **The list is the page.** The header (unchanged), then the nav at 44px lines.
- **A line opens its section alone.** The list is `display: none`, and above the section's `h2` comes `BackLink` with **"Camille Boyd"**: the destination's bare name (r2 D6), as the Birth Plan page's link back to the record already reads (`birth-plan/+page.svelte:60`).
  - Its href is the record's path and search, with no hash.
  - Its click does `history.back()` when the entry before is this record's list, ListBack's own test of whether the address has moved, and otherwise navigates to the bare address.
  - **Focus** goes to the line that opened the section, which takes `aria-current` back as soon as the list is drawn.
  - The browser's Back does the same through the hash.
  - At wide widths this control is `display: none`.
- **T1 at 375:** the Birth Plan line (1). Focus goes to the `h2`, with the back control scrolled to the top. Today's answer bottom is 624 after "Jump to" (r3 hold), and the section now starts higher, so the estimate is ≤ 670. **The build reports it, ≤ 740.**

## 6. Every job, through B

Actions are activations, not counting scrolls. 1280 lands with the phase's first section open (On call, for Camille).

| Job | Today 1280 | B 1280 | Today 375 | B 375 |
|---|---|---|---|---|
| T1 pain-relief answer | 1 (Jump to) | 1 (line) | 1 | 1 |
| T2 eight facts | 0 | 0 (header + 5 lines, ≤ 766) | 0, scrolling | 0, scrolling (the Invoices line is the 7th) |
| T3 last Visit's notes / start writing / Add a Visit's first field | 2 / 3 / 2 | 2 / 3 / 2 (line, Last Visit / + Change / line, Add) | 2 / 3 / 2 | 2 / 3 / 2 |
| T4 newest Message, typing | 1 | 1 (opens Messages, compose focused) | 1 | 1 |
| T5 owed / Record a payment | 0 / 2 | 0 / 2 (line, Record payment) | — | — |
| T5 Void on a signed Contract | 2 | 2 | — | — |
| T6 who sent the Contract / put Bethany on / changed the gap | 1 / 2 / 2 | 1 / 2 / 2 (the Contract line's state line; Activity + kind) | — | — |
| T7 Lena's own fee | 1 | 1 (Contract line) | 1 | 1 |
| T9 stops, skip → Birth Plan | back, Message, list, BP | back, Message, [Call], On call line, BP line: the same formula | same | same |
| T10 a refused read | 0 | 0 ("Could not be read" on the line, the section in place) | 0 | 0 |
| Call the Client (#3006, not a rubric job) | 1 | 1 with F1; 2 without | 1 + scroll (743) | 1 with F1; 2 without |

**No rubric job takes more actions.** The two places B adds one are the Details acts (§3, not jobs) and calling without F1.

## 7. Markup and accessibility

- `<nav aria-labelledby={h1 id}>` names the landmark "Camille Boyd". `<ul>` with one `<li><a href="#id">` per line, `aria-current="location"` on the open one.
- A line's accessible name is its text, the name then the state, with a visually-hidden ", " between them: "On call, Nobody tonight" and "Invoices, $400.00 overdue since Nov 1". The Badge's own icon is `aria-hidden`, so its words carry it.
- Section icons are `aria-hidden`, because the words sit beside them.
- Heading levels: `h1` the name. The pane's open section is the one `h2` in the accessibility tree (closed sections are hidden). The form `h3`s are unchanged. The list holds no headings.
- Keyboard order: skip → back link → header moves → the nav lines in drawn order → the open section. On a pick, focus goes to the `h2` (§4), and Tab continues into that section.
- `aria-current` is never the only cue to the current line: it also takes `--color-surface-container` fill, a 2px `--color-primary` inline-start bar, and primary ink on its name and icon (the accent on active state, DESIGN.md:100).
- **Removed:** "Jump to" (`contentsStrip`, `#jump-to`, `isContentsShown` on the Engagement) and "Back to top" (`tallSections`, `watchSectionHeight`, `focusJumpTo`). With one section drawn, the tallest page is one section. The build reports Camille's tallest at 1440×900, Visits or Activity, est. < 2 screens.

## 8. Icons

Phosphor `light` at 20px (brief, Iconography: "20px beside a section heading"), stroked `--color-on-surface-muted` at rest (the `outline` the brief names is a border tone, and the muted ink holds 4.5:1 on the line), and `--color-primary` on the current line.
- `Icon` picks duotone at 20px (`Icon.svelte:6`, `:27`), so every use passes `weight="light"`.
- Upstream names were checked against `phosphor-icons/core/main/assets/light/` (HTTP 200 for each on 2026-12-07).

| Section | Icon | Synced? |
|---|---|---|
| On call | `phone-call` | sync |
| Birth outcome | `baby` | sync |
| Birth Plan | `clipboard-text` | **already** |
| Visits | `calendar-blank` | sync |
| Messages | `chat-circle` | sync |
| Care Plan | `notebook` | sync |
| Contract | `signature` | sync |
| Invoices | `receipt` | **already** |
| Offers | `handshake` | sync |
| Doula fees | `hand-coins` | sync |
| Activity | `clock-counter-clockwise` | sync |
| Details | `identification-card` | sync |

- Add the ten to `atoms/Icon/manifest.ts`, then run `bun run sync-icons` in `app/`. `manifest.spec.ts` holds that every entry has its generated file.
- **Where else an icon goes on this screen:**
  - the same icon before the pane's `h2` (a section);
  - `chat-circle` on "Message the Client" (#3022: "the header's button", a button that starts something);
  - the Badges' own icons (status badges);
  - BackLink's `arrow-left` (navigation).
- Nothing else. The phone link, the state words and the Details rows take none ("no icon beside a single fact", #3022).

## 9. RecordDetail's API

The list and the pane are an opt-in prop. Without it, every other consumer (portal Engagement, Your account, Client record, Staff member, Engagement request, the portal's invoices, messages and sign-in address) renders byte-for-byte as today.

```ts
interface Section {
  heading: string;
  content: Snippet;
  /** With `sectionList`: the line's icon and state. */
  icon?: IconName;
  state?: { words: string; tone?: 'warning' | 'error' } | { pending: string }; // pending: the placeholder's sample words
}

interface SectionList {
  /** The section the address names (`sectionAddress.ts`), or undefined on a bare address. */
  picked?: string;
  /** Opened on a bare address where the list sits beside the pane: the phase's first. */
  first: string;
  /** The narrow back control's words: the record's name. */
  backLabel: string;
  /** How many lines the loading frame holds, so the list's height is settled before the read lands. */
  pendingLines?: number;
}

sectionList?: SectionList;
```

- With `sectionList`, RecordDetail draws `.record-split`: the `nav` and the `.pane`, with the container query at 60rem. It owns `data-open`, `data-picked`, `hidden="until-found"`, `aria-current` (with the shown-pane observer) and the focus-on-pick.
- `isContentsShown`, the contents strip, Back to top, `facts`, `factsRows`, `details` and `hasDetails` are **removed**. Their only consumers are the Engagement and the style guide's record page. A prop that only a demo uses fails ADR-0018's bar (its 2026-10-31 amendment). The Client record (#2754) takes `sectionList` when it is built.
- The loading frame (`+page.svelte`) passes `sectionList` with `pendingLines` (10, or 11 for an Owner/Admin by session) and bars in place of names. The order is unknown until the Engagement read lands, so no name is guessed. A start note, or a Doula fees line, adds a line at the end of the list and moves nothing above it.

**ADR-0018 amendment (draft):**

> **Amended, 2026-12-07 ([#3022](https://github.com/markgoho/doula-cloud/issues/3022), the founder's arrangement B):** `RecordDetail` gained `sectionList`. The record's sections are a named `nav`, one line each with the section's icon, name and state in a few words, and the picked section is drawn in a pane beside it from a 60rem container, or alone, with a Back link to the list, below it. This supersedes the 2026-11-07 amendment's "Jump to" under the title, and the 2026-11-15 amendments' `facts`, `factsRows`, `details` and "Back to top", which are removed with their one consumer: the lines carry the facts, and Details is a section. The pane is not a tab set. Each section has its own address (the hash every existing link already uses), Back walks the sections the reader opened, and every section stays mounted, so a form half typed survives a switch. The list is not sticky, for the GOV.UK 2018 sticky-element reason the 2026-11-07 amendment gives. Consumer: the Engagement record. The Client record (#2754) is named second.

**DESIGN.md: replace "### Record facts and \"Jump to\"" (`:301-303`) with:**

> ### Record sections
> - **List and pane:** a record's sections are a list on the left, each line a 20px Phosphor `light` icon, the section's name, and its state in a few words from what the page already reads. The picked section is open in the pane beside it from a 60rem container, and a line opens it alone, with a Back link named for the record, below that. Lines are 2rem beside the pane and 44px where the list is the page. A line that needs someone to act carries its state as the amber Badge, late as the red one, and every other state is muted text. The current line takes the surface-container fill, a 2px primary bar and primary ink, as well as `aria-current`.
> - **Address:** each section is its hash. A link to a row inside one (`#visit-<id>`, `#invoice-<id>`, `#contract-<id>`) opens that section. Back returns to the section before, and the bare address opens the phase's first section where the pane shows.
> - **Details** is the last section: contact, created, how the work started, and the acts that change the due date, the care phase and the Doulas.

## 10. Specs

- **`engagement-detail.svelte.spec.ts`** (5,390 lines, about 350 visibility assertions): add one helper beside `setup` (`:118`):

  ```ts
  async function openSection(name: string) {
    const nav = testPage.getByRole('navigation', { name: detailFixture.clientDisplayName });
    await nav.getByRole('link', { name: new RegExp(`^${escapeRegExp(name)},`) }).click();
    await expect.element(testPage.getByRole('heading', { level: 2, name })).toHaveFocus();
  }
  ```

  **Rule:** a test that asserts something in a section other than the phase's first calls `openSection` first, and nothing else changes. No `expect` is removed, weakened, or moved from `toBeVisible` to `toBeInTheDocument`. The PR's diff of that file is additions only, apart from tests about the removed parts: Jump to, Back to top (`:5161`), the facts and the Details aside. Those are replaced one for one by the list's equivalents: line words per state, `aria-current`, focus on pick, narrow back, and the hash resolver.
- **Change, too:**
  - `RecordDetail.svelte.spec.ts`: `sectionList`, and every other consumer unchanged;
  - `sectionOrder.spec.ts`: no note, Details last;
  - `on-call-section.svelte.spec.ts`: opens On call;
  - `engagement-back-link.svelte.spec.ts`: `:46`, the first link is still the back link, ahead of the nav's;
  - `floor.svelte.spec.ts`: the `RecordDetail.svelte#1` criterion;
  - `route-continuum.svelte.spec.ts`: the pane's table floors (§11 B3);
  - the style guide's `record-detail` page.
- **New pure specs:** `sectionLines.spec.ts` (every row of §2's table, loading, failed, empty, role) and `sectionAddress.spec.ts` (each prefix, unknown, bare).
- **e2e:**
  - `client-money.e2e.ts:27` (`name: 'Invoices', exact: true`) and `push-notification.e2e.ts:55` (`'Messages'`.first()): a line's name now carries its state, so both use an e2e twin of `openSection`;
  - every e2e that acts in a section other than the first: `contract-lifecycle`, `offer`, `birth-plan`, `add-client-visits`, `message-attachment`, `keyboard`, `accessibility` (the axe run now also covers the narrow list and one open section);
  - grep `app/e2e` for `Jump to`, `Back to top`, `details-aside`, `#engagement-summary`.

## 11. Build order (Sonnet builders)

1. **B1, the template.** `RecordDetail` `sectionList` (nav, pane, the 60rem query, `data-open` and `data-picked`, `until-found` and `beforematch`, `aria-current` with the pane-display observer, focus on pick, the narrow BackLink), the style guide's record page, and the icon sync of ten names. **Proof:** the RecordDetail spec, with the other consumers' snapshots unchanged; `floor.svelte.spec.ts`; `manifest.spec.ts`; the style guide page at 1280 and 375 shows the list beside a pane and the list alone.
2. **B2, the Engagement.** `sectionLines.ts`, `sectionAddress.ts`, `sectionOrder.ts` (the note into Details, Details last), Details drawn once, the cross-section links and Message the Client setting `#messages`, the loading frame, then deleting `facts`, `factsRows`, `details`, `hasDetails`, Jump to and Back to top from RecordDetail. Specs: `openSection` and the rule in §10. **Proof:** the full app unit suite; at 1280×800 the list's bottom on Camille (Renata, Priya) and on the 12-line worst case is ≤ 800; at 375 the Birth Plan line ≤ 740; after a pick, T1's answer is ≤ 740; every hash in §4 opens its section on the demo (Schedule, Invoices, Contracts, On call, Overview, the email's `#void-request-`); console 0; axe 0.
3. **B3, tables in the pane, e2e and documents.** The pane at 1280 is about 51rem: 1216 − 352 − 42 = 822px. Visits, Invoices, Doula fees and Activity get route floors by #2063's mechanism (`--data-table-table-display`), so they stay tables there (r1: Invoices "must stay a table" at 1280; Activity's What `track: '56rem'` drops to what the pane holds). **Proof:** `route-continuum.svelte.spec.ts`; a stop-and-report if a table needs more than 51rem. Then the e2e updates, the ADR-0018 amendment, DESIGN.md, and the surface brief (baseline rows 6 and 7 re-read: the list is not tabs, by GOV.UK's reason, because each section is an address and Back walks them; row 14 Have it; row 27 per F1; FIRST VIEWPORT). **Proof:** e2e green, the `docs` job green (spelling).
4. **B4, only if F1 is yes:** the Call link in the header's actions, its spec, and `phoneFact`'s words moved to it. **Proof:** at 375×740 its bottom ≤ 740, the Birth Plan line ≤ 740, and 3 decisions counted as 8h counts them.

**Hold still:**
- tokens;
- every component's look;
- the header: the back link, the h1, "Message the Client", the status line and its Badge;
- each section's inner content, order and controls;
- r3's width rule inside a section;
- `sectionOrder.ts`'s phase tables (except the note);
- every BFF read (no new endpoint or field);
- `ListBack`;
- every link into the record, unedited;
- the other RecordDetail consumers;
- 320px with no horizontal scroll;
- 2a's find for "Engagement" returns 0.

## 12. Rubric amendments B forces (the orchestrator writes them, dated)

- **T1:** "Birth Plan" in the list.
- **T3:** the Visits line, not "Jump to → Visits".
- **T8:** the open section is the one `h2` in the accessibility tree; each line names its section and its state; the nav is named for the Client.
- **T9:** the nav lines replace "Jump to" in the stop count.
- **3d:** deleted (no Back to top); 3c's Birth Plan back link to `#birth-plan` opens it.
- **4b, 4c:** the list and the pane replace the facts column (the 60rem container query; RecordDetail's `sectionList`).
- **6a:** the five links are lines.
- **8a:** "the open section's heading, state line and first row".
- **8b:** the list's first lines in place of the facts.
- **8c:** the tallest section's page in place of the whole record.
- **8g:** the amber line joins the header Badge's exemption.
- **8i:** "every line is a section; the whole list on the 1280×800 first screen".
- **1a:** measure the list's top and the pane heading's top.

## Open for the founder

- **F1. Phone in the header.** At 375×740, #3006 asks for the Client's phone on the first screen, and you asked for the header unchanged. Recommendation: "(585) 555-0142" as a second outline link beside "Message the Client", calling her. It is absent when no number is on file. **Yes** accepts it. No keeps the header and puts the number on the Details line, which makes calling 2 actions and leaves #3006's 375 check unmet.
- **F2. Denser lines than the sketch at a desk.** The sketch's lines are about 46px. At that height, no reader's whole list fits the 1280×800 first screen your AC asks for: 9 fit and Priya has 10. Recommendation: 32px lines beside the pane, with the whole line still the target (above WCAG AA's 24px), and 44px lines where the list is the whole page on a phone. **Yes** accepts it.

**Built, 2026-12-09 (#3037, the founder: build F1):** the Doula fees pane is the status-headed card, unpaid fees first. No table, so no fees floor to decide; the Offers' 'cards at 1280' question there is settled by the founder's rule. The card is the shared StatusCard (molecules), used by Offers and Doula fees.
