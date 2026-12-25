# Lena Vasquez — contractor doula

- **Archetype**: Independent doula who takes contracted work from Practices she does not belong to
- **Pronouns**: she/her
- **Surface**: staff app, at more than one Practice
- **Roles**: **Doula** only — no Owner, no Admin
- **Employment type**: **contractor** (see `GLOSSARY.md`, "Employment type")
- **Entry point**: an emailed invitation to Rooted Birth Collective, accepted on an account she already holds at a different Practice — after which individual jobs are offered to her, one at a time

## Who she is

Lena is nine years in and runs her own book. She is not employed by anybody. Two or three times a year she takes overflow work from Rooted Birth Collective: she is offered a Client, the dates, and a fee, and she says yes or no. She also takes work from a second agency across town, and carries her own private Clients besides.

She is not "one of Renata's doulas". She is a business talking to another business, and the difference shows up in what she needs to know: the money on the job, and only the job.

## Why she comes to DoulaCloud

To carry a Practice's Client the way that Practice expects, without being handed the Practice's whole book — and to be able to check, months later, exactly what she agreed to and what she is owed.

## How she uses a Care Plan

The founder knows the work and no doula has been asked ([ADR-0045](../adr/0045-a-doula-is-heard-before-she-is-chosen.md)), so each line below says which kind it is ([#3050](https://github.com/markgoho/doula-cloud/issues/3050)).

- **When she opens it, and for what.** Once she has accepted a job, before she first meets the Client, and again before each Visit. *From doulas' own words:* she scans the last notes on her phone first. What doulas write in public, read 2026-11-09 and 10 (ADR-0088 sets what may be used of it). *Hypothesis:* the first read is the longest, because she knows nobody at the agency who met this Client.
- **Who writes it, and when.** *Hypothesis:* the agency's Doula or the office has started it before she arrives, with the agency's questions and not hers. She adds what she learns, a line at a time, because the agency expects to be able to replace her. *From doulas' own words:* keeping both the agency and the Client informed is double work.
- **What she has to find in seconds.** *Hypothesis:* the support people and their numbers, how to get in, and anything the agency has promised this Client that she would not guess.
- **How it differs.** *Hypothesis:* the Care Plan is the agency's, a Visit's notes are the record that she did the work, and the Birth Plan is the Client's. The terms of the job are in none of them; they are on her Offer.

## Primary journey

From an offered job to a finished, paid one: join the agency, weigh a job she is offered and take it, find it again afterwards, confirm the terms and the fee are what she agreed, do the care work, and close the job out.

## Done looks like

The Engagement she took is finished, she can point to what she agreed and what she was paid, and she never saw a Client who was not hers.

## Watch for

- She is the second negative-permission Persona, and the tighter one. Priya Raman ([employed-doula.md](employed-doula.md)) may read every Engagement at the Practice by design; Lena may not. Where Priya is refused only money, Lena is refused the Practice.
- **One field distinguishes her from Priya.** `practice_memberships.employment_type` is `contractor` for her and `employee` for Priya, and [ADR-0008](../adr/0008-employment-type-gates-the-practice-attachment-gates-the-engagement.md) hangs her whole read rule on it: no ambient reach over the Practice, only the Engagements she is attached to.
- **She already has an account, and the accept route reuses it.** `staffauth`'s accept path resolves her existing `staff` row by `identity_uid` (`resolveStaff` in `api/internal/staffauth/accept.go`) and inserts a `practice_memberships` row for the new Practice, rather than a second `staff` row.
- **The work she takes is recorded as hers.** Accepting an Offer opens an `engagement_attachments` row, and only a granted one with no `ended_at` lets her read the Engagement. A Visit she logged is a record of work and never a key.
- The Contract read gives her the terms without the price the Client pays, and her own fee beside them. Priya reads that price ([#282](https://github.com/markgoho/doula-cloud/issues/282)); Lena never does.
- **What the Practice paid *her* is a record, never a payment.** An Owner or Admin records it as a Fee Payment, and she reads it on **Your offers** ([#2271](https://github.com/markgoho/doula-cloud/issues/2271)). She still invoices Renata from her own books.
- **She may refuse.** An Offer is accepted, declined, withdrawn, superseded or expired, and a decline lasts. An employee can be assigned without one; Lena cannot.
- A contracted job ends. Her attachment ends when the Engagement does, or when an Owner or Admin takes her off it, and her read stops then. Her fee, the terms and what she was paid stay on **Your offers**.
- She works across Practices in one session and moves between them with the Practice switcher more often than any other Persona.
