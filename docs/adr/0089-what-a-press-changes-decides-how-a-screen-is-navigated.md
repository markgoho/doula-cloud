# What a press changes decides how a screen is navigated

Status: accepted, 2026-12-25. Decided by the founder from [the navigation rules](https://claude.ai/artifact/7ywfjfk4DAeL5xZJzDTMdu) (private to the founder), with every screen in the Staff app and Ops put through them.

The app had grown ten ways of getting around, each chosen for its own screen. Filters looked like tabs, tabs looked like a form's question, and a list got a panel because the last list had one. On 2026-12-25 the founder asked for the choice to be made once, at a higher level: "When to use side nav, when to use list/detail pattern, when to show filters, when to show tabbed navigation".

**The control follows from what the press changes. A page has two levels of navigation at most: the side nav, and one more.**

| What the press changes | Control |
| --- | --- |
| Where you are in the app | Side nav |
| Which one you are working on, in a run of short jobs | List with a panel |
| Which rows you see | Filter |
| How the same rows are laid out | View switch |
| Which part of one thing you see | Tabs |
| Which separate job you start, then leave | Overview page |

## Two levels, never three

The side nav is always the first level. A page may add tabs, or a list with a panel, never both. A thing that has tabs never opens in a panel, and a tab never holds a second row of tabs. If a page seems to need a third level, the thing inside it gets a page of its own.

A filter and a view switch are not levels, because they take nobody anywhere. So neither may look like tabs or a menu.

## The tests

- **Side nav: places, not tasks.** A person goes there with no one Client in mind, and goes most weeks. The name is a plain noun that no other place has. A filtered list, a single task and a part of one Client are not places. Past nine places, they go in groups under headings.
- **List with a panel: a run of short jobs.** All three hold: a person works through several in one sitting; each is finished in the panel, in a press or two; and a row still makes sense in a narrow column, as a name and a fact or two. Otherwise the list has the full width and each item has its own page, which is the default.
- **Filter: the same rows, fewer of them.** One yes is enough: every choice shows the same kind of row; "All" would be a sensible choice; two could be wanted at once. It is check boxes beside the search, and what is on says so. [Which control](#which-control-holds-the-choices) says when it is a dropdown instead.
- **View switch: the same rows, another layout.** Nothing is added or taken away. It is the `JoinedChoices` track, the gray one with a raised pill, beside the page's heading.
- **Tabs: parts of one thing a person goes between.** The parts belong to one named thing, whose name is right above them; a person goes back and forth; each part holds something different; and nobody needs two side by side. Seven at most, on one line. Short parts are one page with headings instead, and that is tried first.
- **Overview page: separate jobs a person does and leaves.** There are too many for tabs, or two are rarely opened in a row. Each row shows its current value, and each opens a full page with the overview's name as the way up.

On a phone the side nav is the bar at the bottom, a list with a panel shows the list and then the item, and tabs that do not fit on one line become rows on the first part: each row opens its part as a screen of its own, with the thing's name as the way up and the part's name as the heading.

## Which control holds the choices

A dropdown hides every choice but one, so it is the last resort. The founder decided this on 2026-12-25: "dropdowns should be an option of last resort", with a line at five ("Maybe there's a threshold where we convert to a dropdown, like past 5"). GOV.UK says the same of its own [Select](https://design-system.service.gov.uk/components/select/).

| The choice | Up to five | Past five |
| --- | --- | --- |
| A filter | Check boxes a person switches on (`Link` with `variant="box"`) | One dropdown (`Select` with `pill`) |
| A question in a form | Every answer on the gray track (`RadioGroup`) | Type to find (`RadioGroup` with `findLabel`) |
| A date or a month | Arrows, or the days typed | The same |

- **Count the choices in one group.** A Practice's Doulas are one group; what a list shows is another. "Everything" is not a choice to count.
- **No box on means everything**, so there is no "All" box. Several on in one group means any of them, and two groups together narrow by both. A box that says one thing about a row (Owes money, Contract unsigned) is a group of its own, so it narrows whatever else is on.
- **Clients opens on everyone, and its controls grow with the Practice** (2026-12-26; it opened on the Clients in care before, with Past and No care yet as boxes). The list is under a heading for each stage of care, soonest due first and past last, and each heading gives its count.
  - Under 10 Clients there is no filter: the whole list is one short page.
  - From 10, the boxes: Owes money, Contract unsigned, the Doulas and the due date.
  - Past 30, which is one page of the list, a gray track stands above them: Everyone, In care, Not yet, Past. A person picks where care stands, then narrows it. The count on each part is of the Clients the boxes match, so "Owes money" shows at once that three of them are past.
  - The count is of every Client on record, past ones included. A contractor Doula sees only open care and has neither.
  - **A press never adds or takes away a box.** "Needs you" was a box that came and went with the others; the Overview's own list has that job.
- **A filter that holds one answer at a time is the gray track**, as a form's question is: which days On call shows. Two ranges on at once would mean nothing, so boxes would promise something false. What shows everything is an answer on that track, so there it counts: when an Invoice was paid is six with "Any time", so it is a dropdown.
- **Typed to find keeps every answer in the page.** The first five and the chosen one are drawn before anything is typed, then the answers with a word that starts as typed. Past twenty, nothing is drawn until a letter is. An answer that must not be missed ("No Doula") is put among the first five.
- **A thing to add is not an answer.** "Section heading" was one of six kinds of answer; it is its own "Add a heading" link, and the kinds that are left are five.
- **A place in a list is a number to type**, since it can run past five and nobody looks for "7 of 12" by its words.
- **The count is the Practice's own.** Two Doulas are two boxes, and eight are a dropdown, on the same screen.

## What this changes

- **[ADR-0077](0077-the-look-is-a-soft-mulberry-world-with-a-left-nav-and-facts-without-labels.md), "Layout"**: "Two layers where a person works through a list" now has the three-part test above. "There is no back link" stands for a place in the side nav; a page opened from an overview page or a list links up to it by name.
- **[ADR-0018](0018-templates-are-a-design-system-layer-with-two-named-exits.md), the 2026-12-25 amendment on `Tabs`**: a list's filters and a view switch leave `Tabs`. `Tabs` keeps the parts of one thing.
- **A Client has one page** ([#4791](https://github.com/markgoho/doula-cloud/issues/4791)), not a record and a care page. It is at the address of the care it is open on: the birth to come first, then the newest under way, then the newest that ended. A Client with no care yet has a short page of their own. Its tabs are the same seven for every kind of care, so a part is always in the same place, and a part with nothing in it says so.
- **Find a Client is in the side nav**, on every Staff screen, and it is the only search for a Client by name. It goes to one Client, or to one part of that Client's page, so Clients keeps its filters and loses its search.
- **The places are All Invoices and All Contracts**, because Invoices and Contract are tabs on a Client's page and a place's name is one that no other place has.

## The Client portal follows the same tests

Decided by the founder on 2026-12-25, from the portal's screens before and after. Its side nav holds places alone: Your care, Messages, Birth plan, Contract and Invoices. Notifications and Share your care are things a Client sets once and leaves, so they left it, and Account is an overview page with a row for each and one for the email that signs the Client in.

## What was considered

- **Settings keeps its panel.** A second menu beside the page is common for settings. It was offered as a named exception and the founder did not take it: several settings are long and need the width.
- **Contracts keeps its panel**, because requests to void are answered there one after another. If people mostly come to read one, it fails the test and becomes a full list.
- **How many tabs a Client can bear** is not known. Seven is the most the rule allows, and only a real doula can show whether it is too many.

## Consequences

- [#4788](https://github.com/markgoho/doula-cloud/issues/4788) holds the 11 screens that change. The founder sees each redesign before it is built.
- Until a screen is rebuilt, it keeps the pattern it has. A new screen starts from these tests.
