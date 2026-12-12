# 1a: loading, measured by the orchestrator

Warm tab, Renata, a same-origin iframe of 1280×800, at 364f012b. From Millie Boyd's Client record, the link to her care was pressed (a client-side navigation) with `fetch` wrapped in the frame to hold reads for 2.5s. Tops in px from the frame's top; readings at 300ms, 2300ms (held), 4200ms and 7000ms (landed).

## Every pane read held (`/engagements/<id>/…`), the record's own read let through

| | 300ms | 2300ms | 4200ms | 7000ms |
| --- | --- | --- | --- | --- |
| `h1` | "Millie Boyd", top 159 | same | same | same |
| list's top (first line) | 445 | 445 | 395 | 395 |
| lines drawn | 11 | 11 | 11 | 11 |
| list's bottom | 985 | 985 | 936 | 936 |
| pane heading | "On call", top 445 | 445 | 395 | 395 |
| `aria-busy` elements | 9 | 9 | 1 | 0 |

The list and the pane heading move up 50px when the held reads land.

## The record's own read held (`/engagements/<id>`)

| | 300ms | 2300ms | 4200ms |
| --- | --- | --- | --- |
| `h1` | none drawn | none drawn | "Millie Boyd", top 159 |
| visible text in `main` | "Message the Client" and placeholders | same | the record |
| list placeholder's top | 343 | 343 | 395 (first line) |
| list placeholder's bottom | 883 | 883 | 936 |
| pane heading | none | none | "On call", top 395 |
| `aria-busy` elements | 17 at 300ms on the first run, 1 on the second | | 0 |

The Client's name is not drawn while the record's read is held (the page was reached from her Client record, which names her). The list's top moves down 52px when the read lands.

Not measured here: 375×740, and each of the twelve reads held alone. `reads.md` section 4 has held-against-landed tops per read from a cold context (its 300ms readings are not valid: the dev server compiles on a cold load).
