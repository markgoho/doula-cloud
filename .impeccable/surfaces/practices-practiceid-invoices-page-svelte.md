---
version: 1
slug: "practices-practiceid-invoices-page-svelte"
primary_target: "app/src/routes/practices/[practiceId]/invoices/InvoicesScreen.svelte"
related_targets: ["app/src/routes/practices/[practiceId]/invoices/+page.svelte","app/src/lib/invoice.ts","app/src/lib/components/organisms/DataTable.svelte","app/src/lib/components/molecules/FilterBar.svelte","app/src/lib/components/molecules/SummaryList.svelte","app/src/lib/components/atoms/Badge.svelte","app/src/lib/styles/tokens.css"]
---

Scope: the Staff app, second surface, the Practice-wide Invoices list (#2746). Mode: Operate. Audience and jobs: `.impeccable/rubrics/invoices-list.md` (Renata, Dee, Maya, keyboard, screen reader, phone). Grading: that rubric (40) and `.impeccable/rubrics/craft.md` (20), three blind graders, median.

## Direction contract

THESIS: The category standard, executed at the craft level of Linear, Stripe Dashboard and GOV.UK services (ADR-0063): the familiar arrangement with nothing out of place. The Invoices list is the Clients list's sibling and reads as the same product: same title, filter bar, result line and table, with money in place of care.

OWN-WORLD: The Staff world as `DESIGN.md` records it. One blue for links and the primary action. Filled state badges only where a state needs chasing: amber is owed, red is overdue with its days and written off (failed, DESIGN.md's Signal Red); payment on its way, paid, void and refunded are plain words on a list. The Money cell is the Clients list's (`MoneyAmount`), so a paid row says "$1,500.00 paid" there, once, and its Payment cell says only the day (DESIGN.md, "Money is said once"). Tabular figures for every amount and date; amounts end on one edge.

STORY: An owner or office manager opens Invoices, reads what Clients owe and how much of it is late before reading a row, narrows to the Invoices to chase in two actions, opens the one a check came in for, and trusts the totals because every row under them agrees.

FIRST VIEWPORT: Top bar with the nav; title "Invoices"; what Clients owe and what is overdue, stated compactly; the filter bar above the result line; the list starting in the first screen at 1280px and 375px.

FORM: The category standard (canon). No signature component: a list is not a record (ADR-0063).

## Category baseline

Decided 2026-11-13 (#2866); the sort verdict was reversed the same day (#2869). Read on 2026-11-13: Linear's display options page (https://linear.app/docs/display-options) says "Ordering is allowed in most list views and lets you order issues", by status, priority, last created, last updated, due date and more, and "You can also reverse the sort order", beside its filters and grouping. Stripe's dashboard search page (https://docs.stripe.com/dashboard/search) says list views show "column headings, some of which provide sorting options". The MOJ Design System's sortable table (https://design-patterns.service.justice.gov.uk/components/sortable-table/) says "Use this component when sorting is needed to help find data within a large table of data", combined with the filter pattern. GOV.UK's table component has no sort. Still unread: Stripe's own Payments, Invoices and Customers lists' default order and column editor; Google Calendar's Schedule view grouping events under a heading per day (its help page says only "To find a list of all your events or tasks by day, choose Schedule"); Calendly's and Acuity's lists. An order the BFF does not serve is never drawn by sorting loaded rows in the browser: the list loads 30 rows at a time from a cursor.

The declines were read on 2026-11-13 by an Opus agent and by Gemini; the rows they rejected are builds with their tickets, and a decline they accepted for a weak reason carries the better one.

| Convention | Verdict | Reason |
| --- | --- | --- |
| Filters, with the view in the address | Have it | the rubric's H3 |
| Empty, loading and failed states | Have it | the rubric's H1, H9, T8 |
| A deep link to a row | Have it | the Engagement at `#invoice-<id>` |
| Paging | Have it | "Load more"; the result line counts the rows shown and, while more exist, the whole ("the first 30 of 35") |
| Bulk selection and bulk actions | Declined | nothing on record is done to several Invoices at once, and sending or voiding in bulk is the kind of one-press money change H5 refuses |
| Density and column choice | Declined | the columns are the facts a chaser needs |
| Keyboard shortcuts | Declined (#2956) | no persona asks for one on record, and a single-key shortcut such as `/` needs a setting to turn it off under WCAG 2.1.4; Tab, the search field label and the browser find reach everything; Dee is "the fastest typist in the Practice" (`personas/non-doula-admin.md:13`), which is not a request for one; revisit after the Beta with its own words |
| A list-level export, print or copy | Have it (#2871) | built 2026-11-14: a "Download CSV" button on the title row for an Owner or Admin, every Invoice the applied view, search, order and period match (not the 30 loaded), twelve plain-word columns with no clinical field, one Activity entry per download ("Invoices downloaded", with how many and which slice, never the search's text), and a polite status in place under the title row once the file is handed over ("Downloaded invoices-2026-11-14.csv, 17 Invoices.", the server's file name and row count, cleared when the list changes); both readings rejected "Settings exports the whole Practice": that export is raw tables with clinical records in them, and "unpaid, this month" means joining files; Stripe's lists "filter … or export" (https://docs.stripe.com/dashboard/basics) |
| Row actions without opening the record | Declined | Record payment is a form (amount, day, method), and a second copy of it on the list is a second place for money to be entered wrongly; one action from the row reaches it |
| A reader-chosen order (sent, payment due, amount; each either way) | Have it (#2869) | Linear and Stripe give the reader a chosen order beside the filters; each view's own order stays its default ("All" newest first, "Unpaid" earliest due first, "Overdue" longest overdue first); built 2026-11-13, an Order select in the bar and `aria-sort` on the ordered column |
| The order said to assistive technology (`aria-sort`) | Have it (#2869) | the view orders by a column a screen reader is not told; moved here from #2867 |
| Search by reference or Client | Have it | "Reference or Client" (T4; #1829) |
| A total count | Have it | rewritten 2026-12-25 (#2924): one status line over the list, "14 Invoices", counts what the Doula filter, the days paid and the search find together. The figures at the top (Owed, and Overdue where any is late) follow all three, so they never read as the whole book while a search is on |
| A period (date-range) narrowing | Have it (#2895) | rewritten 2026-12-25: by the day paid, in place of the day sent that #2871 built and #3551 took off the screen. The job is "what was paid to us this year", which the day sent answers wrongly for an Invoice sent in December and paid in January. For an Owner or Admin alone; see "What was paid between two days" below |
| Relative days | Have it | "12 days overdue" in the Money cell (`invoiceStateWord`) |
| Grouping by day, a calendar view | Declined | a book of Invoices is not read by day |
| Time zone shown | Declined | days only, no times |
| Clear all filters | Have it | "Clear filters" beside two tags; one tag's × clears it |
| A next step from an empty result | Have it | "Show all Invoices", and a search's "Search all Invoices for …" |
| A whole-row click target | Have it (#2888) | a click anywhere on an Invoice's row or card opens it on its Engagement, as Stripe's lists do; the row keeps its one link, named by the Client and the reference, for the keyboard and a screen reader; a click while text is selected or after a drag, and a double-click, open nothing extra, so a reference or an amount can still be selected and copied; a modified or middle click opens the same link in a new tab, as Stripe and Linear readers expect |
| A saved or default view | Declined | the address is the saved view; Linear saves "personal preferences or … the default" (https://linear.app/docs/display-options) |
| Filters kept across visits | Declined | the address and the history keep the view |
| A count beside each filter option | Declined | each count is another read, and GOV.UK's filters show none |
| Column resize | Declined | it fights the intrinsic layout (ADR-0024) |
| Inline status change | Declined | an Invoice's state follows its Payments |
| A filter by Doula | Have it | the "Which Invoices" select, with the choice in the address (`?doula=`, `?mine=true`), for a Practice with more than one Doula; the figures, the count and the download follow it (#3763) |
| A state filter for Paid, Void or Written off | Declined | Stripe: "On the Invoices page, you can filter your invoices by using the tabs or chips" (https://docs.stripe.com/invoicing/dashboard/manage-invoices). There the tabs pull one state out of a single table that mixes them; here the states are already apart, each group under its own heading with its own "Load more". The jobs on record are what is unpaid, who to chase, the Invoice a payment came in for, and what was paid in a period (rubric T1, T2, T4, T9): Overdue and Owed lead the list, the search finds one Invoice in any state, and "When paid" lists and totals what was paid in a period, for an Owner or Admin. No record asks for Void or Written off alone, and a second state control beside "When paid" could contradict it |
| New Invoice from the list | Have it ([#4728](https://github.com/markgoho/doula-cloud/issues/4728)) | Stripe: "In the Dashboard, go to the Invoices page, and click **Create Invoice**" (https://docs.stripe.com/invoicing/dashboard). An Invoice is raised from a Contract, so the button opens a drawer of the signed Contracts with something left to bill, found by the Client's name, and a choice opens the Engagement's own form with that amount in it. The empty list offers the same Contracts. For an Owner or Admin |
| A reminder for an overdue Invoice | Build ([#3299](https://github.com/markgoho/doula-cloud/issues/3299)) | Stripe: "Stripe can automatically send reminders or retry the payment for you" (https://docs.stripe.com/invoicing/integration/automatic-advancement-collection). A reminder a person sends is #3299, which waits for the founder's choice of how it is sent. It goes on the chosen Invoice, beside Record payment, not on the row. A reminder sent by itself on a day stays refused: "A passing due date notifies nobody" (ADR-0038) |
| Aging buckets (1 to 30 days, 31 to 60, 61 to 90, over 90) | Declined | QuickBooks: "Four standard periods: 1–30, 31–60, 61–90, 91 and over", to show "how long invoices have been overdue" (https://quickbooks.intuit.com/learn-support/en-us/reports-and-accounting/run-accounts-receivable-ageing-summary-report/00/239137). <!-- spelling:ignore: the address of Intuit's page --> It is a report there, not its Invoices list. Here each late row says its own days, Overdue runs from the longest late to the least, its total is at the top, and Download CSV, for an Owner or Admin, has a "Days overdue" column to group by. A Practice has a handful of late Invoices at once, so exact days on a few sorted rows say who to call sooner than five mostly empty totals; no record holds a job for a total by bucket |
| The Client's phone or email from an overdue row | Have it | Stripe's row menu lets a reader "view the customer details associated with an invoice" (https://docs.stripe.com/invoicing/dashboard/manage-invoices). On the chosen Invoice, for an Owner or Admin, not on each row |

The last six rows were added on 2026-12-25 (#2926) from the list as #3551 rebuilt it: groups, a search and a Doula filter. An Opus agent and Gemini read the six the same day. Both accepted the aging decline. On the state filter, both first accepted the decline and called its reason weak; the reason was reworded, and Gemini then rejected the reworded one, asking for state chips that split Void from Written off so a year's write-offs can be totaled. No record holds that job and Opus did not reject the decline, so it stands; a Practice asking for it reopens it. The rows above them that name a filter bar, a view, an Order select, tags or a table's columns describe the November list and are kept as the record of that round.

## What was paid between two days (#2895, decided 2026-12-25)

- **Where.** A "When paid" select under "Which Invoices", for an Owner or Admin: Any time, Paid this year, Paid last year, Paid this month, Paid last month, Paid between two days. The last one draws From, To and Show under it. The days are in the address as `?from=` and `?to=`, the payer payments screen's own names, and a Doula's address with them in it reads as no period.
- **What the days mean.** The day an Invoice was paid in the Practice's zone, both days included. Today, for "this year", is today in that zone.
- **What changes.** Only paid Invoices are listed. The figures at the top say "Paid in 2026, by the day paid" with the amount, and "Refunded from these" where some of it went back, in place of Owed and Overdue: what is owed has no day paid. What payers paid, under the list, takes the same days. The search, the Doula filter, the count and Download CSV all keep them, and the download's Activity entry says "paid in 2026".
- **Nothing found.** "Nothing paid in 2026." with "Show all Invoices".
- **The day sent is gone.** `sentFrom` and `sentTo` were removed from the Invoices list and its download, because no screen sent them. The Contracts list keeps its own.

## Words (#2924, decided 2026-12-25)

- How an Invoice is paid, By hand or Stripe, is "How paid" on the chosen Invoice and in Download CSV's header. "Billed" is a Contract's word, the sum of its Invoices (GLOSSARY.md), and names nothing on this list.
- With a search on, Owed and Overdue are the totals of what the search finds.

The order is built in #2869: one control at every width with its value in the address, the ordering column's `th` saying it with `aria-sort`, and the BFF serving each order with a cursor tied to it. A header-only button vanishes in the record cards at 320px (ADR-0024).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict and DESIGN.md
