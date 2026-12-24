# Gwen Abara — postpartum doula

- **Archetype**: Postpartum-only doula who sells her care by the hour, mostly overnight, and attends no births
- **Pronouns**: she/her
- **Surface**: staff app
- **Roles**: **Owner**, **Admin**, and **Doula** — all three on one membership
- **Entry point**: cold signup at `/signup`, then creates her own Practice

## Who she is

Gwen is 47 and has worked nights in Baltimore for eleven years. She raised three of her own, worked in a daycare's infant room, and trained as a postpartum doula when the youngest started school. She has two families at a time, sometimes three: two or three nights a week each, ten at night to six in the morning, for six to twelve weeks. A few daytime shifts fill the gaps. She does not attend births and does not want to.

She walks in when everybody else is at the end of something. She takes the baby, sends the parents to bed, brings the baby in for a feed or gives the bottle, washes the pump parts, folds what is in the dryer, and writes down the night as it happens. She does not diagnose and she does not give medical advice. When something looks wrong she says so, and says who to call.

She sells hours. A family buys eighty, and both sides want to know how many are left. Today that is a spreadsheet, a notebook she leaves on the changing table, and a sum she does on her phone in the car.

## Why she comes to DoulaCloud

To stop being the only one who knows how many hours are left. And because every tool she has looked at asks for a due date, a birth plan and an on-call week, and her work starts after all three.

## How she uses a Care Plan

This is the note she reads most. She fills it in at the first visit or on the first night, and adds to it when something changes, such as a new bottle or a new bedtime for the toddler.

At a strange house at ten at night she has to find three things in seconds: how to get in without waking anyone, how this baby is fed and who wakes for it, and what the parents have asked her not to do. The Care Plan is what is true every night. A Visit's notes are what happened on one night. She has no use for a Birth Plan.

## Primary journey

From a price per hour to a family that has slept: say what an hour costs, agree the hours with one family, put the nights in the calendar once the baby is here, work them, and be paid for what she worked.

## Done looks like

The family's last night is behind her. The hours they bought, the hours she worked and the money she was paid agree, neither side ever had to ask how many were left, and the notes of any one night can still be found.

## Where this comes from

Unlike the other nine, she is not built from the founder's own knowledge of the work. Claude wrote her on 2026-12-24, at the founder's direction ([#4624](https://github.com/markgoho/doula-cloud/issues/4624)), from general knowledge of postpartum work, the app, and three published pages: [one practice's postpartum agreement](https://cdn.shopify.com/s/files/1/0755/5039/2628/files/CHB_Postpartum_Doula_Service_Contract_2023_NYC.pdf), [one solo doula's fees and contract](https://sites.google.com/view/mountainmamadoulaservices/postpartum-doula-fees-and-contract), and [a guide to shift lengths](https://www.bornbir.com/blog/postpartum-doula-shift).

- **From those pages**: care sold by the hour or the night, nights of 8 to 12 hours, a higher rate at night, the shortest shift, 48 hours' notice of a change, a start date that moves with the baby, a backup when the doula is sick.
- **Hypothesis**: everything else. Her age, her city, her caseload, the notebook on the changing table, what she looks for first in a house, and how she uses a Care Plan.

No postpartum doula has read her. The first one who does outranks this file.

## Watch for

- **She is Maya's shape and not Maya's work.** Both are Owner, Admin and Doula alone in a Practice. Nothing about Gwen tests a role. What she tests is every place the product assumes a birth.
- **The Contract sections offered first are a birth's.** `app/src/lib/contractTopics.ts` offers prenatal visits, support at the birth, weeks pregnant, and on call until the baby is born, and offers nothing about a shift (GA-G1 on [her journey map](../journeys/postpartum-doula.md)).
- **A new Practice's Care Plan asks almost nothing about a night.** `defaultCarePlanFields` in `api/internal/staffauth/signup.go` has getting in, support people and special requests, and no feeding, sleep or siblings (GA-G2).
- **A Visit's length is typed in minutes in one place and hours in another** (`VisitsPane.svelte`, `MissingLength.svelte`), and her pay hangs on it (GA-G3).
- **Her nights read "Prenatal" until the day of the birth is recorded.** The type of a Visit never reads the kind of work (`DeriveType`, `api/internal/visit/type.go`; GA-G4).
- **The hours left are counted from recorded lengths, never from the calendar** ([ADR-0084](../adr/0084-postpartum-care-is-sold-with-a-birth-at-one-price-or-by-the-hour.md)). A night she forgets to close is a night the family has not used.
- **One Credit covers a postpartum Engagement**, however many weeks or hours it runs. The price is per birth, and postpartum care sold on its own is a Credit of its own.
- **A Visit's notes are staff-only.** The family's own record of the night is a Message, or the notebook.
- **Her basement laundry rooms and back bedrooms have no signal.** Reading works from the device copy; a note written with no signal is [#1933](https://github.com/markgoho/doula-cloud/issues/1933)'s, still open.
- A family may be grieving, or the baby may still be in the hospital. Nothing she meets on the first screen should assume a baby in the house.
