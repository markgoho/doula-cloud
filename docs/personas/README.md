# Personas

Ten people the journey maps (`docs/journeys/`) and test plans (`docs/test-plans/`) refer to by name. Each file names one archetype. Rename the person freely; keep the file slug, because journey and test-plan files correspond to it one-to-one.

**The ten are fixed, and only the founder adds one.** The list was nine until 2026-12-24, when the founder added Gwen Abara, the postpartum doula ([#4624](https://github.com/markgoho/doula-cloud/issues/4624)): nobody on it stood for a doula whose whole practice is postpartum work. That is the bar for the next one. It has to be a way of working, or of arriving at DoulaCloud, that none of the ten stands for, and never a second person of a kind already here. A new persona arrives whole, with a journey map, a test plan and a named agent.

A simulation needs more people than this — a fourteen-doula agency is eleven colleagues Priya works beside — and those are **Extras**, not another persona: a name, a Practice, a role and a reason to open the app, with no journey map, no test plan, and no friction log in their voice. See `GLOSSARY.md` and [the World](../simulation/worlds/rooted-birth-collective.md).

The four invented doulas who read the website before it changes are not personas either. They have not signed up, know nothing but the page in front of them, and live in [`docs/readers`](../readers/README.md).

## These are proto-personas

Nine of them are built from the founder's own knowledge of the work, which is not research, and from what the schema and handlers actually do. The tenth, [Gwen Abara](postpartum-doula.md), was written by Claude from general knowledge and a few published pages, and her file says which facts have a source. None of them comes from interviews, surveys, or analytics. That is a legitimate and named practice, but it carries an obligation: treat every one of them as a hypothesis to be falsified, never as evidence of what users do. Do not cite them as user research.

Two consequences:

- A test plan or a friction log is heuristic evaluation, never user research (#760). The first real evidence is a call in `docs/research/beta-agency-interviews.md` or a Practice's act on the product. Where a persona is contradicted by it, the persona is wrong, not the finding ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)).
- Nadia Haddad ([loss-client.md](loss-client.md)) is the persona most likely to be wrong and most costly if she is. Her journey map should not be finalized on assumption alone — it wants input from a doula who has supported a client through a loss.

Every file answers four questions the journey maps need:

- **Surface / Roles** — which app they use and what they may do there.
- **Entry point** — where their journey starts.
- **Primary journey** — the one goal that defines their journey map.
- **Done looks like** — the end state that closes the journey.

A `Watch for` list ends each file. Those are the friction points the journey map is expected to hit; several are known gaps in the current schema, not oversights in the persona.

## Needs, never capabilities

A persona file states what the person **needs**. It must never state what the product **does** — not in "Primary journey", not in "Done looks like". Those two sections describe the person's own goal and their own idea of finished, and a reader must be able to trust that none of it is a claim about the code.

Every claim about what the code does belongs in `Watch for`, with a `file:line` or a migration name. Two files broke this rule and were corrected while the practice-side journey maps were drafted: `practice-owner.md` asserted that a Doula is assigned to an Engagement (no such column exists), and `non-doula-admin.md` named `payments/invoice.go` as owner-gated (it is not). Both errors read as settled fact and would have sent a test plan looking for a screen that was never built.

## Practice side

| File | Archetype | Person |
| --- | --- | --- |
| [solo-birth-doula.md](solo-birth-doula.md) | Owner + Admin + Doula in one person | Maya Okonkwo |
| [postpartum-doula.md](postpartum-doula.md) | Postpartum-only doula, sells care by the hour | Gwen Abara |
| [practice-owner.md](practice-owner.md) | Multi-doula practice owner | Renata Alvarez |
| [employed-doula.md](employed-doula.md) | Employed doula, no admin rights | Priya Raman |
| [contractor-doula.md](contractor-doula.md) | Contracted doula, outside the business | Lena Vasquez |
| [non-doula-admin.md](non-doula-admin.md) | Office manager who never works a Visit | Dee Whitlock |
| [evaluator-doula.md](evaluator-doula.md) | Prospect deciding whether to sign up | Tasha Bell |

## Client side

| File | Archetype | Person |
| --- | --- | --- |
| [first-time-client.md](first-time-client.md) | First pregnancy, full birth engagement | Hannah Sorensen |
| [returning-postpartum-client.md](returning-postpartum-client.md) | Second baby, postpartum support only | Camille Boyd |
| [loss-client.md](loss-client.md) | Pregnancy ends in loss mid-engagement | Nadia Haddad |
