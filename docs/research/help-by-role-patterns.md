# How help sites show what differs by role and account size

Question ([#4302](https://github.com/markgoho/doula-cloud/issues/4302), part of [#4298](https://github.com/markgoho/doula-cloud/issues/4298)): how do well-made help sites show help that differs by the reader's role, by how the reader is employed, or by the size of the account, and which of those patterns suit Help at `doula.cloud/help`?

Every outside page below was read on **2026-12-23**. No browser was driven, so no claim here comes from watching a page run. A page was read either through a fetch tool that returns a summary with quotations (**fetched**) or as raw HTML searched for the text (**HTML**). Where the fetch tool said a page did not have something, that is a weaker claim than where it found something: one of its misses (Square's audience line) turned up in the HTML.

## Short answer

Keep one page per section. Say near the top who has the section and who can act in it, put each difference where it happens, and word both by **what the reader can see** as well as by role name. Do not use tabs, a role switcher, or a page per role.

## What published guidance says

- **Do not make readers sort themselves into an audience to get in.** Nielsen Norman Group lists the problems: "Users don't know which group to choose", and self-identifying "creates an additional step and takes people out of their task mindset". It allows audience navigation where content is unique to each group, and as secondary navigation. Source: <https://www.nngroup.com/articles/audience-based-navigation/> (2015; fetched).
- **GOV.UK's research found the same.** Audience labels were misread, readers skipped pages they assumed were not for them, and needs crossed the groups the team had defined. It recommends labels that describe the information, and says audience labeling may still work inside a page. Source: <https://insidegovuk.blog.gov.uk/2014/07/18/hey-you-there-the-trouble-with-audience-based-navigation/> (2014; fetched).
- **Tabs hide content.** GOV.UK says not to use them when readers need to compare across tabs, read in order, or move between pages, and to try the content without tabs first. Without JavaScript its tabs show all content on one page with a table of contents. Source: <https://design-system.service.gov.uk/components/tabs/> (fetched).
- Nielsen Norman Group: content that is essential to a task should not sit in a tab that is not selected. Source: <https://www.nngroup.com/articles/tabs-used-right/> (2024; fetched).
- **Collapsed content is for the few.** GOV.UK: "Do not use the details component to hide information that the majority of your users will need." Source: <https://design-system.service.gov.uk/components/details/> (fetched). Nielsen Norman Group adds that content under an accordion may be missed: <https://www.nngroup.com/articles/accordions-on-desktop/> (2023; fetched).
- **GitHub's own style guide** uses "permission statements" to say which role a task needs, asks for as few words as possible, does not require explaining why, and says to name only the role at the level of the action. Source: <https://docs.github.com/en/contributing/style-guide-and-content-model/style-guide> (fetched).

## Patterns seen

"Reader who does not know their role" and "Absent section" are this note's analysis, not the source's.

| Pattern | Example | Needs JavaScript | Reader who does not know their role | Absent section |
| --- | --- | --- | --- | --- |
| "Who can use this feature?" block near the top | GitHub: <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets> (HTML). One block names who can view, who can change, and which plans | No: the text is in the HTML | Must already know whether "admin access" means them. Nothing is hidden | Works: the page can say who does not have the section before the reader hunts for it |
| The same block at the foot | Slack: <https://slack.com/help/articles/201402297-Create-a-channel> (HTML): under "Who can use this feature?", two lines, "By default, members and sometimes guests" and "Available on all plans" | No | Reaches the steps first and may fail at them | Poor: found after the hunt |
| Audience line under the title | Square: <https://squareup.com/help/us/en/article/5822-team-permissions> (HTML): "Who is this article for? Account owners or team members with team management permissions." Gusto: <https://support.gusto.com/article/100009811100000/view-sign-and-upload-documents-for-us-employees-or-contractors> (fetched; this is the employment-type case) | No | Can stop reading wrongly, the GOV.UK finding above | Says who the page is for, not what to do if it is not you |
| Page per audience, with "if you're a manager, see ..." | Gusto: <https://support.gusto.com/article/112700542100000/set-up-and-manage-gusto-time-tracking-for-admins> (fetched): "This article is for admins.", with links for managers and for employees. Plain HTTP requests get a bot challenge here | Not checked | Has to choose a page first | A role without the section gets no page; a reader who lands on another role's page needs the cross-link |
| One page, several audiences, difference inside the steps | Gusto: <https://support.gusto.com/article/220926135030750/track-your-goals-in-gusto-for-employees-us-contractors-or-managers> (fetched) | No need in the pattern | Reads everything and sees which steps match the screen | Fits a shared section; needs a top line for an absent one |
| Sentence by what the reader sees, plus who to ask | Slack, same channel article (HTML): "If you can't create a channel, find a Workspace Owner to ask for help." | No | **Works without knowing any role** | Carries over directly: "If Invoices is not in your menu" |
| Inline note where the difference occurs, including in a table cell | Shopify: <https://help.shopify.com/en/manual/your-account/users/roles/permissions/settings-permissions> (fetched): "Only the store owner can deactivate the store." | No | Sees the limit at the moment it matters | Cannot cover a whole absent section alone |
| Notes on preset levels and exceptions | Jobber: <https://help.getjobber.com/hc/en-us/articles/115009568687> (fetched): four presets, each building on the last, plus admins; "You don't need to be an admin to *use* certain features, but you must be an admin to *access their settings*." | No | Must know the preset name | Explains levels, not menus |
| Roles-by-features table | Slack: <https://slack.com/help/articles/201314026-Permissions-by-role-in-Slack> (fetched): several tables, symbols for yes and conditional, footnotes for plans | No | Must know which column is theirs | Good single overview; a section is a row |
| Long can and cannot list per role | Stripe: <https://docs.stripe.com/get-started/account/teams/roles> (fetched) | No | Very long; no way seen to find your own role | Organized by role, so a feature is hard to look up |
| List of role definitions | Slack <https://slack.com/help/articles/360018112273-Types-of-roles-in-Slack>, Notion <https://www.notion.com/help/whos-who-in-a-workspace> (both fetched and HTML). Neither page was seen to say how to find your own role | No | Guesses from the descriptions | Not about sections |
| Tabs (by device, as an example of the mechanism) | Slack channel article: Desktop and Mobile tabs. Both sets of steps are in the HTML | The switching is a script or CSS matter; not checked here | A role tab forces a choice before reading | Content for other roles is out of sight, and one person with three roles has no single tab |
| Tabs by plan | Slack: <https://slack.com/help/articles/115004855143-Manage-who-can-notify-a-channel-or-workspace> (HTML): steps split into "Free, Pro, and Business+ plans" and "Enterprise plans" | The switching is a script or CSS matter; not checked here | Has to know the plan before reading the steps | A choice between versions of one section, not a way to say a section is absent |
| Choice preselected by the link | GitHub: `?tool=NAME` on a link opens an article with that tool's tab selected: <https://docs.github.com/en/contributing/writing-for-github-docs/creating-tool-switchers-in-articles> (fetched). It switches by tool, not by role | Likely yes; not checked | The link would choose for the reader | The only example read of a link carrying context into help |
| "How to check your role" | Clockify: <https://clockify.me/help/getting-started/check-your-assigned-role> (fetched): open the Team page and find your name in the Role column | No | Answers it, if the reader can open that page | Fails where the page that shows roles is itself hidden |

### Account size and plan

No page read here split help by the number of people in an account. The nearest thing is plan: GitHub puts plan availability in the same block as the roles; Slack says "Available on all plans" in its block and marks paid-plan items in its permissions tables; Gusto states plan limits in a sentence where they apply (URLs in the table). All of these stay on the same page. Slack also splits procedures into tabs by plan (the notify article in the table). That does not carry over well: a reader has one plan but can hold three DoulaCloud roles at once, and the site ships no script.

### Not found

No public, signed-out help page that reads the reader's role and changes itself was found. Zendesk can limit an article to chosen user segments, which depends on the reader signing in: <https://support.zendesk.com/hc/en-us/articles/4408893875610-How-can-I-limit-access-to-articles-categories-or-sections> (fetched). Help is public and indexable, so that route is out.

## Other site limits

- `docs/adr/0071-the-site-has-four-sections-and-every-search-page-leads-somewhere.md` says a new kind of page needs a section there first, so Help needs adding to it.
- The table limit in `docs/adr/0072-a-site-page-is-a-wide-column-and-only-its-prose-is-held-to-the-measure.md` is noted under the third prototype below.

## What works without JavaScript

The site ships none (`docs/adr/0051-the-marketing-site-is-sveltekit-not-hugo.md`, with one stated exception on the home page).

- Every text pattern above: top block, audience line, inline note, table, separate pages.
- `<details>`, including exclusive groups with `name`: <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/details> (fetched). The HTML standard says that both fragment navigation and find-in-page open a closed `<details>` that holds the target: <https://html.spec.whatwg.org/multipage/browsing-the-web.html> and <https://html.spec.whatwg.org/multipage/interaction.html#ancestor-revealing-algorithm> (HTML). That is the specification, not a check of browsers.
- A link with a fragment, such as `/help/invoices#contractor`, with `:target` to mark the passage it lands on: <https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/:target> (fetched). This is how the app could point at a passage it knows applies. It can mark one passage only, so it cannot express several roles at once.

## DoulaCloud's readers

From `docs/personas/` (proto-personas, not research) and `app/src/routes/practices/+layout.svelte`.

| Menu difference | Who does not see the section |
| --- | --- |
| Invoices | A contractor who is only a Doula |
| Staff | Anyone who is not an Owner or Admin |
| Offers | Anyone at a Practice with one Staff member, including a solo doula who holds all three roles |
| Clients, Schedule, On call, Invoices, Contracts, Offers | Everyone at a Practice with no Client yet, except while inside one of them |

So absence has three causes (role, employment type, and the state of the Practice), and a role line alone explains only the first two. A role is also held per Practice, so "you are a contractor" is true at one Practice and false at another.

**Where the app tells a person their role.** In the Practice switcher and the Practice chooser (`membershipLabel`), which matter to a person in two or more Practices; in the feedback panel (`StaffFeedback.svelte`, role and Practice name); and on the Staff screens, which only Owners and Admins have. A Doula at a single Practice has no obvious place to look. This is the reason not to rely on role names alone.

## Worth prototyping

All three keep one page per section under its menu name, need no JavaScript, and hide nothing. None depends on knowing who is reading.

1. **A short "who has this" block under the page title**, saying who sees the section in the menu and who can act, plus the one line for when it is missing. Model: GitHub's block, placed where GitHub and Square put it, not at the foot as Slack does. For Invoices, something like "Owners, Admins and employed Doulas. Not in your menu? A contractor Doula who is not an Owner or Admin does not have it." For Offers, "Shown once your Practice has a second person on Staff." The wording is a sketch, not reviewed copy. Prototype it on Invoices and Offers, because they fail for different reasons.
2. **Differences in place, worded by what the reader sees**, with who to ask. Model: Slack's "If you can't create a channel, find a Workspace Owner to ask for help." This is the one pattern found that works for a reader who does not know any role name. It also serves a reader with all three roles, who simply never meets the condition. Prototype it on a section everyone has but not everyone can use fully, such as Contracts or On call.
3. **One table on `/help`: the nine sections against the four kinds of Staff**, with footnotes for "second Staff member" and "first Client". Model: Slack's permissions tables. It answers "why does my menu differ from my colleague's" once, so each page's block can stay short. Prototype it at 320px first. On this site a table has no scroll box of its own, its column headings do not wrap, and it must fit 320px by its words (ADR-0072), so four role columns is the risk; one row per section with a sentence may beat a grid.

A companion to 1 and 2, not a fourth pattern: one place on `/help` that says how to find your role. It has no good answer for a single-Practice Doula until the app shows the role somewhere obvious, or the line is "ask your Practice's Owner".

**Not recommended.** Role tabs or a switcher (hides content, forces a choice, has no tab for three roles at once, and likely needs a script). A page per role (the guidance above, up to five times the pages to keep current, and the map's starting position is one page per section). Sections hidden by sign-in (Help is public).

## What stays unknown

- Whether real doulas know their role name in DoulaCloud. No one has been asked; the personas are hypotheses.
- How any example behaves on screen or with scripts off. No browser was used.
- Whether the browsers Help supports open a closed `<details>` for a fragment or find-in-page, as the standard says.
- How GitHub's tool switcher renders with no script.
- No help page read links from a product to help using the reader's **role**. The GitHub example carries a tool choice.
- Apart from GitHub's style guide, no published guidance was found on role differences in help pages. The audience guidance above is about site navigation, so applying it inside a page is an inference.
- The Microsoft and Google style guide pages opened say nothing direct about role differences (<https://learn.microsoft.com/en-us/style-guide/procedures-instructions/writing-step-by-step-instructions>, <https://developers.google.com/style/procedures>; Google does allow separating multiple ways of doing a task by pages, headings, or tabs).
- Whether a reading-level measure changes any of this belongs to the writing guidelines, not this note.
