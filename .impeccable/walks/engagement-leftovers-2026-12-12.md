# Engagement record pane leftovers, acts walk, 2026-12-12 (#3057, #3063, #3064, #3072, #3077, #3079, #3097, #3103)

`bun run dev:full` at offset 7 (`http://localhost:5873`), each act driven by a headless Playwright script as Renata (Owner), one act at a time, at the widths below. Shots stay out of the repo, as for the #3100 walk. A refused or failed read was made by answering the request in Playwright; the BFF was otherwise real.

| Act | Record, width | Result |
| --- | --- | --- |
| Write off INV-0026 | Quinn Bishop 1280; Harper Calloway 375 dark | Confirm took focus on its heading; "INV-0026 is written off. The $500.00 stays billed."; row reads Written off; no overflow |
| Void | Morgan Falk 375 (row arrived open, overdue), Jamie Estrada 320, Quinn Dunmore 1280 | "INV-0014 is void. The $1,000.00 is back in Left to bill."; Create Invoice offered after |
| Create Invoice, Change not pressed | Quinn Dunmore 1280, Morgan Falk 375 dark | "Invoice created."; new row INV-0039 / INV-0040 with the default due day |
| Payment on its way, loading, refused | Jamie Falk 375; Millie Boyd 375 | "Payment on its way. You can record a payment by hand if this bank payment does not go through."; Skeleton; "We could not load the Invoices. Try again" |
| Demo seed order | 40 Invoices across the Practice | 0 created before their Contract was signed |
| Birth outcome, live birth (Casey Estrada 1280) and never learned (Quinn Estrada 375 dark) | | "What this changed" lines match the record: header "Born Dec 12, 2026", no due date; On call pane "On call ended on Dec 12, 2026."; Birth Plan pane "No Birth Plan. The birth outcome is recorded."; never learned: Birth Plan "closed to the Client" |
| Outcome with no activity row | Imani Brooks 375 (activity fields removed from the read) | statement shows, no "Recorded by" line. No seeded outcome lacks one |
| Activity filters | Millie Boyd 1280 | Care and Visits, Contract and money, Doulas and on call each show only their kind; Load more twice reaches 120 rows and the button goes; first press shows the 50 already read, the second reads the next page |
| Activity empty, none of this kind, refused, failed, Load more failed | Ingrid Larsen 375 dark (empty list answered); Imogen Okafor 375; Millie Boyd 375 | "Nothing has happened yet."; "Nothing of this kind yet."; "We could not load the Activity. Try again"; Load more failure shows the BFF sentence and "Try again", which loads the rest |
| Messages line, prior-year day | Millie Boyd 1280 (Message dates moved back a year) | link name "Messages, Unanswered since Dec 12, 2025"; pane "Unanswered since Fri Dec 12, 2025, 6:42pm." |
| Care Plan | Grace Whitfield 320 light; Millie Boyd 375 dark; 320 light loading and refused | not started, Start the Care Plan, "Started Dec 12, 2026 by Renata Alvarez."; loading Skeleton; refused with Try again; no overflow |
| Care Plan save with no network | Millie Boyd 375 | "We could not reach the service. Check your connection and try again."; field open with what was typed |
| End care (completion reason form) | Imani Brooks 375 | reason form, "Care is now Completed." takes focus; Activity "Care ended. Reason: The work finished as agreed" |
| Reopen link in Birth outcome | Imani Brooks 1280 | "Go to Reopen (correction)" moves focus to the header's Reopen button |
| Take off | Millie Boyd 375 | confirm is in place inside the Doulas dialog (one dialog open); "Bethany Kroll is off this work."; Activity "Doula taken off: Bethany Kroll" |
| Put a Doula on | Tamsin Reyes 375 | "You are on this work."; Activity "Doula added: Renata Alvarez" |
| Give a due date | Imogen Okafor 375 | "The due date is now Mar 15, 2027."; Activity "Due date set to Mar 15, 2027" |
| Start care, Birth or Postpartum | Grace Whitfield 1280; Reese Bishop 1280 | "Care is now Active."; "Now set to Postpartum."; Activity rows "Care became Active", "Type of care changed from Birth to Postpartum" |
| Mark fee paid, Remove payment | Reese Bishop 320 | dialogs fit; Cancel returns focus to the opener; "Recorded: Lena Vasquez paid $450.00 ..." takes focus; "Payment to Lena Vasquez removed." takes focus |
| Doula fees loading, refused, five fees | Reese Bishop 375 dark, 320 | Skeleton; "We could not load the Doula fees. Try again"; five cards, no overflow; a long name makes the footer button two lines (60px against 44px) |
| Dialog at 320 | Reese Bishop (fees), before the fix | left 0, 310px wide, touching the left edge; fixed (see PR) |
| Dialog width form step and check step | Invoice Record payment 640, 1280, before the fix | 605 then 446, 736 then 475; fixed (see PR) |
| No-email, erased, Intake and 37-weeks records, header and Details | Odette Fairweather, Erased Client, Harper Calloway, Millie Boyd at 320, 375, 1280 light and dark | 0 overflowing; one portal line per record, no second Notice |
| Offers strip | Tamsin Reyes | "Awaiting a decision until Dec 19" is one line at 375 and 1280 and two at 320 |

e2e (offer, add-client-visits, contract-lifecycle, client-money, birth-plan, message-attachment): 11 passed.
