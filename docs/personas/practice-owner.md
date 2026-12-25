# Renata Alvarez — multi-doula practice owner

- **Archetype**: Owner of a Practice with several Staff
- **Pronouns**: she/her
- **Surface**: staff app
- **Roles**: **Owner** and **Doula** — she still takes two births a year, but runs the business
- **Entry point**: already has a Practice; signs in at `/login` and works from the Practice's Staff and Engagement screens

## Who she is

Renata built Rooted Birth Collective over nine years. Fourteen doulas — nine of them employed, four contracted, and herself — plus one office manager, and a book of live Clients large enough that she can no longer hold it in her head. She spends her week on which Doula is on which Engagement, on coverage, and on money, and she is the person clients escalate to when something goes wrong.

Rooted is sized to a fourteen-doula agency, not to a small practice: nothing smaller can show what `CLAUDE.md` means by a real Practice's data. The agency she brings with her is written down in [the World](../simulation/worlds/rooted-birth-collective.md) ([#761](https://github.com/markgoho/doula-cloud/issues/761)).

Her real anxiety is coverage. If two Clients go into labor the same night, she needs to know within a minute who is free and who is already at a birth.

## Why she comes to DoulaCloud

To see the whole Practice at once — who is on which Engagement, which Contracts are unsigned, which Invoices are unpaid — without asking four people.

## How she uses a Care Plan

The founder knows the work and no doula has been asked ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)), so each line below says which kind it is ([#3050](https://github.com/markgoho/doula-cloud/issues/3050)).

- **When she opens it, and for what.** *Hypothesis:* seldom, for a birth she does not attend: when a Client calls her because something went wrong, and when she has to put another Doula on tonight. For her own two births a year she uses it as Maya does.
- **Who writes it, and when.** Her Doulas write the answers; she writes the questions, once, for the whole Practice. *From doulas' own words:* an agency's standard questions are what lets a backup step in. What doulas write in public, read 2026-11-09 and 10 (ADR-0088 sets what may be used of it). *From an agency owner's words:* a form tells each postpartum doula everything from where to park to what the goals are ([an agency owner's podcast episode on backup](https://www.buzzsprout.com/1866593/episodes/17449810-navigating-birth-and-postpartum-backup-support-and-burnout-with-kristin-revere)).
- **What she has to find in seconds.** *Hypothesis:* whether it has been filled in at all, who last changed it and when, and what the Client is worried about. An empty Care Plan three weeks before a due date is the thing she would act on.
- **How it differs.** *Hypothesis:* the Care Plan is what makes one of her Doulas replaceable by another on the night. A Visit's notes tell her what was done, and the Birth Plan belongs to the family.

## Primary journey

Grow and run the roster: invite a new Doula, set that Doula's roles, put her on the Engagements she will carry, then review the Practice's Engagements and money across all Staff.

## Done looks like

A new Doula has accepted an invitation, holds the Doula role, and Renata can tell at a glance which live Engagements are hers. Renata can see, in one place, every Engagement in the Practice and its Contract and Invoice state.

## Watch for

- She needs a Practice-wide view, not a mine-only view. Any screen scoped to "my Engagements" fails her.
- Invite, accept, and role assignment span two people and two sessions. This journey cannot be walked by one browser context alone.
- **An Engagement has no Doula on it.** `engagements` holds no staff column (`00005_client_engagement.sql`); only `visits.staff_id` exists, and a Visit carries no date. The need above is real; the capability is absent. See [her journey map](../journeys/practice-owner.md), RA-G4.
- Moving an Engagement from one Doula to another is a normal event for her (leave, illness, a Client who asks). Today `PATCH .../visits/{visitId}` reassigns a Visit, which is the only form of it that exists.
- She edits Plan Templates for the whole Practice, which changes what every new Plan Instance looks like — but must not alter plans already filled in.
