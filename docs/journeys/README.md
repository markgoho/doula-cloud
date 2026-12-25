# Journeys

One primary journey map per [Persona](../personas/). Each file slug matches its persona file slug one-to-one, and the test plans (`docs/test-plans/`) will match both.

## What a journey map is here

**Not a task flow.** The destination of this effort is test plans, and that pulls hard toward "journey map = an ordered list of clicks". Every map therefore carries two layers:

- an **experience layer** — what the Persona is thinking, what hurts;
- an **interaction layer** — the concrete, numbered steps through the product.

Test plans derive from the interaction layer alone. `journey-gap` issues derive from **both**, and the highest-value gaps come from the experience layer.

## Fixed structure

Every map uses the same five sections in the same order, so a test plan can cite a step by id (`Renata 3.2`) and a gap by id (`RA-G4`):

1. **Header** — persona link, goal, entry point, done looks like.
2. **Moment of truth** — the one make-or-break moment in this journey. This is the lead for prioritizing the gap backlog.
3. **Words** — the domain term beside the Persona's own word for it. `GLOSSARY.md` is the language of the model and of the team; it is not automatically the copy on screen. Where the two diverge sharply, that divergence is a finding.
4. **Stages** — `Stage N — Title` (a stage added before Stage 1 is `Stage 0`, so that no step id that another document cites moves), each with the experience layer first (**Thinking**, **Pain points**, **Budget**), then the interaction layer as numbered steps `N.1`, `N.2`.
5. **Gaps found** — a table of `<initials>-G<n>` rows, each naming its stage and which layer it came from.

A sixth section, **Open decisions**, is optional: questions a journey exposes but cannot answer alone. These are not gaps and must not become `journey-gap` issues.

### The Budget line

Thinking and Pain points say what a stage costs the Persona in words, and every gap they produce is shaped "a capability is missing". So a walk can prove she got through and still cannot say what it cost her. The **Budget** says that as a number ([#1683](https://github.com/markgoho/doula-cloud/issues/1683)). It sits in the experience layer, after Pain points and before the numbered steps, as a list with one budget line per term:

```markdown
**Budget**:

* **Screens**: 2 (Hick's Law, Flow)
* **Decisions**: 4 (Hick's Law, Miller's Law)
* **Memory**: yes (Working Memory)
* **Time**: 400 ms, 100 ms (Doherty Threshold)
* **Confirmation**: yes (Peak-End Rule)
* **Cold**: yes (Paradox of the Active User)
* **320px**: yes (ADR-0024)
```

The budget lines take `*` bullets and the numbered steps keep `-`, because two lists with the same marker and only a blank line between them render as one list.

The seven terms, in this order, each stated in the words [The Laws of UX](../design/brief.md#the-laws-of-ux) section of the design brief already uses, and each line cites the law that sets it:

| Term | Value | What it holds the stage to | Law |
| --- | --- | --- | --- |
| **Screens** | a whole number | At most this many screens crossed from the stage's entry to its end. The entry is the screen the stage's first step starts on; a screen the stage only passes through counts, and a screen outside the product (an email, Stripe's hosted pages) does not. | Hick's Law, Flow |
| **Decisions** | a whole number, never above 7 | At most this many decisions on one screen at once — a field to fill, an option to choose, a button that changes what happens next. | Hick's Law, Miller's Law |
| **Memory** | `yes` | Nothing the Persona must remember from an earlier step to complete a later one: an earlier answer a later step depends on is still on screen. | Working Memory |
| **Time** | `400 ms, 100 ms` | Each routine act in the stage completes in under 400 ms and is acknowledged within 100 ms. Over 400 ms, the work is done optimistically or with a skeleton, never under a spinner. | Doherty Threshold |
| **Confirmation** | `yes` | The stage ends in a confirmation that says what happened and what is next. On a stage that only reads, the end is the thing read, named so she knows she has the right one — whose it is and when it last changed. | Peak-End Rule |
| **Cold** | `yes` | Usable cold, on the first visit, with no tour and no tooltip; help is inline, at the field. | Paradox of the Active User |
| **320px** | `yes` | Every screen in the stage is complete and usable at 320px wide. | [ADR-0024](../adr/0024-layout-is-intrinsic-and-320px-is-a-conformance-commitment.md) |

**How Decisions are counted.** Five rules, all settled:

- A radio group, a select or a date input is one decision, not one per option ([#1649](https://github.com/markgoho/doula-cloud/issues/1649)'s note on Renata Alvarez's 0.B, applied on [#2184](https://github.com/markgoho/doula-cloud/issues/2184)).
- A choose-several question (a checkbox group) is one decision too, not one per box ([#2300](https://github.com/markgoho/doula-cloud/issues/2300), 2026-10-30). GOV.UK, the reference under ADR-0021, treats a checkboxes component as one question on one page, and [#2014](https://github.com/markgoho/doula-cloud/issues/2014) built `CheckboxGroup` as `RadioGroup`'s sibling, one fieldset under one legend. Miller's Law still limits how many boxes one group may hold.
- On a hub page, each headed group of rows is one decision, however many **Change** links it holds. Settings is 7: its six groups and **Delete this Practice** (the founder's decision on [#2185](https://github.com/markgoho/doula-cloud/issues/2185), 2026-10-29, counted it as 5 for four groups; [#3617](https://github.com/markgoho/doula-cloud/issues/3617)'s Settings list drew six headed groups, so the count is 7, which is the table's cap; changed 2026-12-19, #3747's walk). "Check your answers" is a single group, so each of its **Change** links still counts.
- A list that grows with the Practice's own records (the questions on Plan Templates or Client Fields, the Clients list) is one decision, however many rows it holds, because picking which record to open is one choice. The Plan Templates list is 4: the tabs, the list, **Add a question** and **Next, check your Contract Template** (the founder's decision on [#2193](https://github.com/markgoho/doula-cloud/issues/2193), 2026-10-30; 2026-12-19, #3747's walk: [#3635](https://github.com/markgoho/doula-cloud/issues/3635) removed **Next, check your Contract Template**, so the list now holds 3, not re-measured). "Check your answers" is not such a list: it is a fixed set of the form's own answers, each **Change** a different answer to reconsider, so each one still counts.
- A Decisions budget is measured on a quiet day ([#2570](https://github.com/markgoho/doula-cloud/issues/2570), the founder's decision of 2026-11-01). A block drawn only when something needs her (**No Doula yet** after a declined Offer, a waiting Request, an Offer, Stripe wanting more, an expired invitation) does not count against it. Renata's stage 1 Pain points name those blocks. No page and no budget changes for it.

**A budget is a number or a yes-or-no, never prose.** A reason a stage needs a looser number goes in Pain points, not on the budget line. A budget is a **target**, not a measurement: the walk measures it, and a number one walk recorded (Priya Raman's 0.83 screens of scroll and 1.7 s on a Pixel 7, [#237](https://github.com/markgoho/doula-cloud/issues/237)) is evidence that stays in the plan — in its Run log, or in the note on the budget step it bears on — never on the map.

**A stage carries the lines that apply to it, and the moment-of-truth stage carries all seven.** Screens and 320px apply to every stage with a screen of the Persona's in it. Decisions applies where she fills or chooses something, Memory where a later step needs an earlier answer, Time where the act is one she repeats, Confirmation where the stage changes something, and Cold where she meets the screen for the first time. A stage with no screen of hers in it (an act another Persona does for her) carries no Budget.

Each budget line becomes one step in the test plan, and a budget step that fails becomes a `journey-gap` on the map that owns the stage, with the budget line quoted. [`docs/test-plans/README.md`](../test-plans/README.md)'s "Budget steps" section says how each one is marked and measured.

### One gap, one ID

A gap gets its ID on the map that **owns** it — normally the first map where it bites hardest. Every other map that hits the same root **cites that ID** and never mints a new one. This is what makes the deduplicated `journey-gap` backlog possible; without it the same missing capability arrives three times under three names. A gap that is genuinely a different question, even on the same screen, gets its own ID.

## Status

These are drafts against **proto-personas** — assumptions grounded in the schema and handlers, not in research.

**The first nine have now been walked**, and Gwen Abara's, added on 2026-12-24, was walked on 2026-12-25 ([#4628](https://github.com/markgoho/doula-cloud/issues/4628)) ([#209](https://github.com/markgoho/doula-cloud/issues/209)), so the gaps below are no longer hypotheses read out of the code: each one was attempted against the running product. The walks minted eleven new gap IDs, narrowed three, and falsified one map's reasoning outright (Dee's stage 5).

**The same nine have been walked a second time** ([#329](https://github.com/markgoho/doula-cloud/issues/329), walk tickets [#2170](https://github.com/markgoho/doula-cloud/issues/2170)–[#2178](https://github.com/markgoho/doula-cloud/issues/2178), 2026-10-27 and 28). Seven journeys are completable end to end. Tasha's is completable from `/signup` but not from where it starts, because the marketing site is exempt from the run ([#284](https://github.com/markgoho/doula-cloud/issues/284)). Lena's stops at 7.1, because nothing records what she was paid (LV-G3, [#2271](https://github.com/markgoho/doula-cloud/issues/2271)). The walks minted **44 gap IDs**, almost all of them failed budget steps:

| Map | New gap IDs | Count |
| --- | --- | --- |
| [evaluator-doula.md](evaluator-doula.md) | TB-G8 to TB-G12 | 5 |
| [solo-birth-doula.md](solo-birth-doula.md) | MO-G12 to MO-G16 | 5 |
| [practice-owner.md](practice-owner.md) | RA-G11 to RA-G18 (RA-G18 on the older [#428](https://github.com/markgoho/doula-cloud/issues/428)) | 8 |
| [non-doula-admin.md](non-doula-admin.md) | DW-G9 to DW-G14 | 6 |
| [employed-doula.md](employed-doula.md) | PR-G10 to PR-G12 | 3 |
| [contractor-doula.md](contractor-doula.md) | LV-G10 to LV-G15 | 6 |
| [loss-client.md](loss-client.md) | NH-G9 to NH-G12 | 4 |
| [first-time-client.md](first-time-client.md) | HS-G8 to HS-G11 | 4 |
| [returning-postpartum-client.md](returning-postpartum-client.md) | CB-G7 to CB-G9 | 3 |

The walks narrowed one gap: LV-G3's owed half is answered, since the fee she accepted is on the Offer and her Engagement, and its paid half is re-filed as [#2271](https://github.com/markgoho/doula-cloud/issues/2271). They walked 37 steps that the first run had left `missing-feature`, now that the gaps behind them are closed, and found each one performable. They falsified two expected results (Dee's 7.2-a and Priya's 2.1-b). Since the walks, TB-G8, TB-G11, MO-G16, NH-G10 and NH-G11 have closed by a budget change, and TB-G9 and TB-G10 were built and closed on a re-walk ([#2264](https://github.com/markgoho/doula-cloud/issues/2264), 2026-11-01). [`docs/test-plans/README.md`](../test-plans/README.md#the-second-run) has the walk-by-walk record and the nine verdicts.

Every gap now carries an **Issue** column in its map's `## Gaps found` table, pointing at the `journey-gap` issue that owns the work — except where another wayfinding map owns the capability outright ([#225](https://github.com/markgoho/doula-cloud/issues/225) for roles, employment type, attachment and Offer; [#212](https://github.com/markgoho/doula-cloud/issues/212) for the Client register).

## Practice side

| Map | Persona | Moment of truth |
| --- | --- | --- |
| [evaluator-doula.md](evaluator-doula.md) | Tasha Bell | The first screen after she creates a Practice |
| [solo-birth-doula.md](solo-birth-doula.md) | Maya Okonkwo | Adding the first Client: does the paper folder fit? |
| [postpartum-doula.md](postpartum-doula.md) | Gwen Abara | Six in the morning: closing the night in two minutes |
| [practice-owner.md](practice-owner.md) | Renata Alvarez | Two Clients in labor the same night — who is free? |
| [non-doula-admin.md](non-doula-admin.md) | Dee Whitlock | Finishing the paperwork without the doula |
| [employed-doula.md](employed-doula.md) | Priya Raman | The Birth Plan, on a phone, in a hospital corridor |
| [contractor-doula.md](contractor-doula.md) | Lena Vasquez | The offer, before she has said yes |

## Client side

| Map | Persona | Moment of truth |
| --- | --- | --- |
| [loss-client.md](loss-client.md) | Nadia Haddad | The first screen after three weeks away |
| [first-time-client.md](first-time-client.md) | Hannah Sorensen | Printing the Birth Plan and handing it to a stranger in scrubs |
| [returning-postpartum-client.md](returning-postpartum-client.md) | Camille Boyd | Both of her Engagements, in one list, under the login she already has |

Nadia's map was written **first**, ahead of the two it overlaps, per the method standard: walk the stress case before the journeys it crosses.
