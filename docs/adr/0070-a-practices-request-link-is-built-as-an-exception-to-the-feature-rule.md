# A Practice's request link is built as an exception to the feature rule

> **Note, 2026-12-17.** The feature rule this ADR is an exception to is retired: see the amendment at the top of [ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md). What is decided here about the feature itself stands. The sentences that test a later feature against the rule no longer apply.

> **Amended 2026-12-23 on [#4435](https://github.com/markgoho/doula-cloud/issues/4435): an Admin turns the request link on and off too.** Where this ADR says an Owner turns it on, read an Owner or an Admin. [ADR-0006](0006-read-follows-the-role.md#amendment-2026-12-23--an-admin-changes-the-practices-website-request-link-and-name) has the rule.

[ADR-0048](0048-nothing-holds-a-practice-here-but-the-next-family.md)'s fourth position is the feature rule: "A feature ships when a Practice cannot run one Engagement from intake to care ended using only DoulaCloud without it", "never because a competitor has it". It is the second test of [Doula Cloud v1: which features are essential to ship (#172)](https://github.com/markgoho/doula-cloud/issues/172), kept as the standing rule after launch. Before launch the same map had already ruled on this feature: a "Client-filled intake form / marketing-site lead capture" was ruled out of v1 on [v1 features: getting started (#175)](https://github.com/markgoho/doula-cloud/issues/175), because Staff-entered intake alone is enough to run an Engagement. <!-- brand:ignore: the title of #172 as it was filed -->

The founder's decision below names the feature rule and does not mention #175's ruling. Building the link before launch departs from that ruling too, for this one feature.

On 2026-12-11 the founder asked for a public "Request a consultation" link a Practice can put on her own website ([A Practice has a public "Request a consultation" link (#3169)](https://github.com/markgoho/doula-cloud/issues/3169)). The issue's first acceptance criterion asked for the feature rule to be checked, and the check was run the same day and recorded on the issue. The feature does not pass:

- A Practice can run an Engagement without it. A Staff member adds the Client and starts the Engagement by hand, which is the intake ADR-0048's First Value position describes. A public form saves her typing and blocks nothing.
- The two reasons it was proposed are outside the test. The comparison pages ([#3085](https://github.com/markgoho/doula-cloud/issues/3085)) show three other tools with client booking or intake forms, which is "because a competitor has it". The search strategy wants a link each Practice puts on her own site, which is a reason about DoulaCloud's reach and not about her Engagement.
- ADR-0048's other route, "when more than one Practice asks for the same thing or her act on the product shows it", is not met either. No Practice has asked.

The founder decided on 2026-12-11 to build it anyway. His words, on #3169: "since the SEO value is clear let's proceed even if it doesn't pass the feature ship rule". His reason is that each Practice that puts the link on her own website links to `doula.cloud`. The same day he took the design's recommendations and made three rulings on it, which are recorded below.

This ADR supersedes nothing. ADR-0048 is unchanged, and so is #175's ruling on every other kind of client-filled form.

**A Practice's public request link is built before launch as an exception to ADR-0048's feature rule, for this one feature. The rule itself stands and the exception admits nothing else. A person sends a Practice a Consultation Request through the link: a name, an email address, and optionally a phone number and a message. The request's data is the Practice's, and DoulaCloud stores it for her and enforces only its deletion after 90 days.**

## The decision

### The exception, and what it leaves alone

- **One feature.** The request link is built although it fails the feature rule. The founder's reason is the link each Practice's website gives `doula.cloud`, and he said so in the words quoted above.
- **The rule is not amended.** Two other routes were open on the issue: an amendment to ADR-0048 that admits a feature for reach, or a ruling that a family's request is part of "intake" so that the test passes. Neither was taken. A later feature proposed for reach, or because a competitor has it, is tested against ADR-0048 as written and cannot cite this ADR.
- **[ADR-0015](0015-three-facts-on-an-engagement-the-person-lives-in-the-login.md) stands.** The product still has no lead or prospect concept on an Engagement. A Consultation Request is not an Engagement and not a Client, it locks no Credit, and `intake` is still onboarding and never a lead. An Engagement still exists only for a person the Practice has taken on.
- **The words "lead", "prospect" and "inquiry" stay banned** in the domain language. The new terms are below.

### Two new terms

- **Consultation Request.** A person's request, sent through a Practice's request link, asking the Practice to get in touch. It is not a Client, not an Engagement Request, and not an intake form. "Engagement Request" and the `engagement-requests` route were already taken.
- **Request link.** The public address `doula.cloud/p/<slug>/request` that a Practice's Owner turns on, and which she puts on her own website.

It is a request and not an intake form. The test: it creates no Client, it answers none of the Practice's Client Fields, and the Practice cannot add a question to it. If custom questions are ever added, this stops being true and the copy that depends on it is revisited.

### Which Practices get the link

- **Any Practice, once an Owner turns it on in Settings.** It is off by default. On by default would create an inbox nobody reads and would publish every Practice's existence, which nobody has decided to do (`site/src/routes/p/[slug]/+page.server.ts` has no index page for the same reason).
- **One slug per Practice, whichever website answer she gave.** The slug moves from `practice_websites.slug` to `practices.slug`: nullable, unique, set once. It is minted with the existing `website.SlugCandidate` retry at the first hosted publish or the first time the link is turned on. A Practice that never answered the website question has no `practice_websites` row to hold one, and two slug columns cannot share one unique index.
- **A Practice on her own website** gets `doula.cloud/p/<slug>/request`, while `doula.cloud/p/<slug>` stays a 404.
- **Turning it on reuses the machinery of [#443](https://github.com/markgoho/doula-cloud/issues/443)**: a site rebuild is queued, the state reads pending, live or failed, and the link to copy is shown only once it is live.
- **Turning it off is enforced by the BFF at once.** The static page goes at the next build. A Practice in its deletion window ([ADR-0031](0031-practice-deletion-is-a-thirty-day-window-then-the-erasure-cascade.md)) is treated as off, and the query that builds the pages filters on it.

### The form

One page, four questions. The heading is "Request a consultation with {Practice name}".

| Question | Required | Rule | Why |
| --- | --- | --- | --- |
| Your name | Yes | One field, `autocomplete="name"`, up to 100 characters | The Practice must address the person. The name is never split, as [#498](https://github.com/markgoho/doula-cloud/issues/498) rules for a name carried into intake. |
| Email address | Yes | `type="email"`, up to 254 characters | It is the Practice's reply channel, later the Client's contact address, and the key for telling a repeat from a new request. Required, so the browser can check the form fully with JavaScript off. |
| Phone number (optional) | No | `type="tel"`, stored as typed, up to 30 characters | For a person who prefers a call or a text. |
| Message (optional) | No | A textarea, up to 1,000 characters, no placeholder | Its hint: "You could say what support you're looking for and when your baby is due or was born. Don't include medical details." |

- **Email required and phone optional.** The alternative, either one, cannot be checked by the browser without JavaScript.
- **No due date field.** `GLOSSARY.md`'s Engagement Request entry has the Staff member state the due date, because she did the intake call; a structured field asserts a pregnancy, a reason the design draws from ADR-0015; and DoulaCloud signs no BAA. The hint lets a person say it in her own words.
- **No check-answers page, and one page, not four.** `doula.cloud` holds no state between pages. This departs from `docs/design/govuk-alignment.md`'s Check answers and Question pages rows, and the departure is recorded there.
- **A confirmation page, `/p/<slug>/request/sent`.** This departs from the same document's "No confirmation pages". The reason: the person who sent the request has no screen to be returned to. It says:
  - "Request sent" as the heading, then "{Practice name} has your request."
  - "A person at the practice will reply by email, or by phone if you gave a number."
  - "DoulaCloud hasn't sent you an email."
  - "If {Practice name} doesn't add you as a client, your request is deleted 90 days from today."
- **No response time is promised**, because the product cannot keep that promise for the Practice.

### Where the request lands

**Tables.**

- `consultation_requests`: `id`, `practice_id`, `name`, `email`, `phone`, `message`, `dedupe_digest`, `received_at`, `state` (`waiting`, `added`, `dismissed`, `expired`), `decided_at`, `decided_by_staff_id`, `dismissal_reason`, `client_id`, `details_removed_at`. CHECK constraints mirror the lengths and the state rules. The grants allow no DELETE, as `engagement_requests`' do.
- `practice_request_links`: `practice_id`, `enabled`, `page_state`, `page_checked_at`, `page_check_detail`.
- `consultation_request_outbox`: `request_id`, `staff_id`, in the standard outbox shape.

**Audit trail.** The one `activity` log ([ADR-0022](0022-one-activity-log-with-a-subject-and-three-kinds-of-actor.md)) gains a subject kind for a Consultation Request. A Staff member's act records the Staff actor; expiry records `system`, shown as "DoulaCloud". Receipt writes no activity row: the row's own `received_at` is the record, so no fifth actor kind is needed and DoulaCloud is not made the author of a person's act. Turning the link on and off are activity rows on the Practice.

**Who sees it.** Owner and Admin only (`staffauth.OwnerAndAdmin`), for reads and for acts. They already start work directly and they receive the email, and a request is the contact detail of a person who is not a Client.

**Screens.** A list and a detail page at `app/src/routes/practices/[practiceId]/consultation-requests/`; a roll-up "Consultation requests waiting" on the Practice landing page; and a "Request link" section in Settings with the switch (Owner or Admin since 2026-12-23, [#4435](https://github.com/markgoho/doula-cloud/issues/4435)), the state, the link and the snippet. Amended 2026-12-16 on [#3604](https://github.com/markgoho/doula-cloud/issues/3604), the founder's call: a waiting request is dealt with in the Overview's panel too, whole, with both acts, so the list read carries the phone and the message as the detail read does, to the same Owners and Admins; the detail page stays for the notification email's link and for a decided request. Neither read is kept on the device.

**Two acts.**

- **Add as a Client.** It opens the existing intake name question with the name carried unsplit, and the existing duplicate check runs. On save, one transaction creates the Client with the email and phone copied server-side, marks the request `added`, and nulls the request's name, email and phone so those facts live in one place. The message stays, linked from the Client's record. "Use the existing Client" on the duplicate page links the request without creating a Client.
- **Dismiss with a reason.** One of: not a real request, duplicate, not going ahead, could not reach the person, asked to be deleted. It deletes the name, the contact details and the message at once and keeps the row. The page says so before the press. Nobody is emailed.

**Notification.** A Platform Notification to every Owner and Admin through `outbox.MailWorker`, carrying nothing a person typed, under [ADR-0009](0009-notification-is-one-term-two-voices-keyed-by-recipient.md)'s content rule: "DoulaCloud: a new consultation request is waiting", with a link to the list. At most one per recipient per Practice per hour. No email goes to the person who sent the request, ever: the address is unverified, and an automatic reply would make the form a relay for mail to any address. No reminder is sent about a request nobody answered, which [ADR-0043](0043-a-date-is-a-trigger-only-when-someone-set-it.md) forbids.

**Retention and deletion.**

- A request still `waiting` 90 days after receipt has its details removed and becomes `expired`. A daily sweep does it, following `feedback`'s `deleteExpired`. The date is fixed by the person's own act of sending and is stated to both sides: the confirmation page says it and the Staff screen shows it. Expiry sends no message, so ADR-0043 has nothing to refuse.
- Erasure nulls the kept message (`api/internal/client/erase.go`).
- A merge repoints `client_id` (`api/internal/client/merge.go`).
- Practice deletion deletes the requests that were never added, explicitly, because the Erasure cascade only reaches Clients.
- The export gains `consultation_request.csv`, without the digest (`api/internal/export/entities.go`).

### The abuse boundary

All of it is enforced in the BFF. The page's `maxlength` and `required` attributes are a courtesy.

- **Rate limits** through `ratelimit.Wrap`: per IP, 5 an hour and 20 a day; per Practice, 30 an hour, with `PathValueRule("slug")`. The per-Practice limit is the one that protects her inbox.
- **A honeypot.** One visually hidden field labeled "Leave this empty", with `autocomplete="off"` and out of the tab order. If it is filled, the BFF answers success and stores nothing.
- **No timing check and no CAPTCHA.** A prerendered page cannot carry a signed time, and one set by a script would refuse a person without JavaScript.
- **Size.** `http.MaxBytesReader` at 16 KB, a rune limit on each field, and two content types only.
- **What is refused.** An unknown slug, a link that is off, or a Practice in its deletion window: 404. Bad fields: 422. Over a limit: 429. A wrong origin: 403.
- **CSRF.** `https://doula.cloud` is not added to `EXPECTED_ORIGINS`. [Decide the app's launch domain, keeping a Practice's public links under doula.cloud (#3069)](https://github.com/markgoho/doula-cloud/issues/3069) leans toward `app.doula.cloud`, which is same-site with the marketing origin, so a Lax `__session` cookie would ride a POST from the marketing origin to every app route. The `/api/public/` prefix gets its own origin allowlist, and the handler never reads a cookie.
- **Row-level security.** The public write runs with no Practice session. One SECURITY DEFINER function resolves the slug, inserts the request and queues the outbox rows, and it is added to the definer record that `api/internal/rlsguardrail` checks.
- **Message text** is printed as plain text and never turned into links.
- **Accepted residual.** Requests from many IP addresses can use up one Practice's hourly limit and block real requests to her for that hour.

### Static-site mechanics

- **The page is prerendered, like `/p/<slug>`.** `scripts/sync-practice-pages.ts` gains a second query and writes `site/request-links/<slug>.json` with the slug, the name and whether a hosted page exists. Since #3341 the query runs in `practice-pages.yml` and reaches the build through the bundle in `gs://doula-cloud-site-data`. A family's first view waits on no Cloud Run cold start, and the layout is not copied into Go templates.
- **One narrow rewrite on the `site` target** in `firebase.json`: `/api/public/**` to `doula-api`. Today only the `app` and `ops` targets rewrite `/api/**`. Hosting serves exact-match static content ahead of rewrites, so the form posts to a path other than the page's own. [ADR-0056](0056-the-hosting-rewrite-stays-and-a-google-run-caller-on-the-direct-path-is-an-accepted-residual.md)'s residual applies to this rewrite as to the others.
- **The endpoint** is `POST /api/public/practices/{slug}/consultation-requests`.
- **Without JavaScript** it is a plain `<form method="post">`, URL-encoded, and the browser's own validation covers the required fields and the email format. Success is a 303 to the absolute `https://doula.cloud/p/<slug>/request/sent`. A refusal is a 303 to one of three static pages, `/request/not-sent`, `/request/try-later` and `/request/closed`, each of which tells the person to go back, where the browser restores her answers. The design does not say whether those three sit at the site root or under `/p/<slug>/`; the endpoint slice (#3175) fixes the paths.
- **With JavaScript** the route sets `csr = true`, as `site/src/routes/tools/due-date-capacity/+page.ts` does. It adds `novalidate`, posts JSON, and shows the GOV.UK error summary and field messages from the `apierr` shape (a 422 with `details` keyed by field).
- **Idempotency.** A digest of the Practice, the lowercased email and the message. A match within 24 hours returns the same success with no new row and no email. The route is registered as exempt from `Idempotency-Key`, with that as the reason.

### Privacy

**A request's data is the Practice's** (the founder's ruling, 2026-12-11). She decides about it. DoulaCloud stores it for her and enforces only the 90-day deletion.

**A new Privacy Policy version lands in the same commit as the page**, as the teaser's did: the text, `site/src/lib/legal.ts` and `api/internal/legal/legal.go` (one file since #2189, `api/internal/legal/history.json`). It is then published in ops, as `docs/environment.md` describes. It needs no notice period, because no Owner has accepted the current version: DoulaCloud has not launched. The version:

- adds a section "If you send a request to a practice": what is collected; that only the practice's Owners and Admins read it; that Mailgun sends the practice an email carrying none of what was typed; that the sender gets no email from DoulaCloud; that the request becomes part of the client record if she is added; that it is deleted on dismissal or after 90 days; and whom to ask for deletion;
- edits "Who decides about your data", which today gives every site visitor's data to DoulaCloud;
- corrects "No other page runs a script.", which `tools/due-date-capacity` already made false and the request page makes false again;
- states the IP address kept for rate limiting. `rate_limit_buckets` keys on the raw IP address and nothing deletes old buckets, so a sweep of this endpoint's buckets after a day is added and the policy says "up to a day";
- adds the request to "How long we keep data".

**On the page itself**, above the button: "Your request goes to {Practice name}. DoulaCloud is the software the practice uses and stores the request for the practice. DoulaCloud doesn't sell it or use it to advertise to you." With a link to the Privacy Policy.

### Search

- **The request page is indexable, self-canonical and listed in the sitemap** (the founder's ruling, 2026-12-11). His only reason for building the feature is the link, and a link that points at a `noindex` page is likely to lose its value. The accepted cost: the page may appear beside a doula's own website in a search for her own name.
- **Not indexed and not in the sitemap:** `/sent` and the three outcome pages.
- **On the page:** the same "DoulaCloud" credit link as [#3068](https://github.com/markgoho/doula-cloud/issues/3068), with the brand name as its text.
- **What she pastes:** the bare URL, or `<a href="https://doula.cloud/p/<slug>/request">Request a consultation</a>`. The anchor is her call to action in her words, and she may change it. No keyword anchor, no badge, no widget, no iframe and no `utm` tags.

### Copy

"A client can't book a visit or fill in an intake form" stays true and stays. What changes, after the feature is deployed and through [ADR-0068](0068-site-copy-is-reviewed-by-an-agent-that-did-not-write-it-and-read-aloud-by-the-founder.md)'s two passes:

- `docs/marketing/message.md`'s "Intake forms" row is rewritten.
- `docs/copy/home-page.md` and `site/src/routes/+page.svelte` gain one feature line: "You get a link to put on your website. A family uses it to send you a name, an email address and a message."
- `docs/copy/compare-doulado.md` and `docs/copy/compare-honeybook.md`, with their `comparison.ts` files, say after the rival's lead-form fact that DoulaCloud has a request link, then "A client can't pick a time or fill in an intake form."
- `docs/copy/vendor-listings.md` gains a feature row. A "contact form" or "lead form" box may be ticked; "intake form" and "online booking" stay unticked.

### It is built before launch, in eight slices

The founder's third ruling: it is built before the January 2027 launch. The order, each slice needing the ones named:

1. This ADR, the glossary and the pointers (documents only).
2. The slug moves to the Practice: [#3173](https://github.com/markgoho/doula-cloud/issues/3173).
3. The request link setting, which needs 2: [#3174](https://github.com/markgoho/doula-cloud/issues/3174).
4. The public endpoint, which needs 3: [#3175](https://github.com/markgoho/doula-cloud/issues/3175).
5. Notification and expiry, which need 4: [#3176](https://github.com/markgoho/doula-cloud/issues/3176).
6. The app inbox, which needs 4: [#3177](https://github.com/markgoho/doula-cloud/issues/3177).
7. The site page and the Privacy Policy version in one commit, which need 4, 5 and 6, so that no request arrives before a screen can show it: [#3178](https://github.com/markgoho/doula-cloud/issues/3178).
8. The copy changes, which need 7 deployed: [#3179](https://github.com/markgoho/doula-cloud/issues/3179).

## Where this sits beside neighboring ADRs

These are readings made while this ADR was written down. The founder ruled on none of them.

- **[ADR-0069](0069-search-pages-start-before-launch-and-each-is-rewritten-in-a-doulas-words.md)** names four kinds of indexed page. A request page is none of them: it is a Practice's page, like a Practice Page, and it is indexed by the ruling above. ADR-0069's "no form stands between a doula and the answer" is about the calculators and is untouched. Its rule against a page that exists only to rank is not broken, since the page does a job for a family and a Practice.
- **[ADR-0044](0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md)**'s sixth position, "no lead magnet and no second list", is about what the site asks of a doula. The request form collects for a Practice, and DoulaCloud never writes to the address typed into it.
- **[ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md)**'s test asks whether the founder would say, on the same surface, what a technique is and why it is there. The design did not run that test on the Settings section. The founder's reason is stated in this ADR; whether the section's copy states it is settled in the slice that writes that copy (#3174).

## Two assumptions, and where each is proved

- **A form POST through the site rewrite arrives intact and the browser follows the 303.** The design cites Firebase's own documentation for Cloud Run rewrites accepting POST (https://firebase.google.com/docs/hosting/full-config). It is proved once on a preview deploy with JavaScript off, in the site page slice (#3178).
- **A link to a `noindex` page loses its value.** The only source found is Google's John Mueller in 2017, reported at https://www.seroundtable.com/google-long-term-noindex-follow-24990.html: a long-standing `noindex, follow` ends up treated as `noindex, nofollow`. It is old and it is one source. Nothing in the build proves it; the ruling to index does not wait on it.

## What was considered instead

**An amendment to ADR-0048 that admits a feature for reach, or a ruling that a family's request is part of "intake".** Not taken. The founder's decision is an exception for this one feature and not a change to the rule.

**Waiting for more than one Practice to ask.** Not taken. That is ADR-0048's own route after launch, and the founder chose to build before launch on the search reason alone.

**The link on by default.** Not taken: an inbox nobody reads, and every Practice's existence published without her deciding it.

**A due date field.** Not taken: the Staff member states the due date, a structured field asserts a pregnancy, and DoulaCloud signs no BAA.

**Either an email address or a phone number.** Not taken: the browser cannot check it without JavaScript.

**A CAPTCHA or a timing check.** Not taken: a prerendered page cannot carry a signed time, and a script-set one refuses people without JavaScript.

**Adding `https://doula.cloud` to `EXPECTED_ORIGINS`.** Not taken: it would let the marketing origin POST to every app route with the session cookie attached.

**A page rendered by the BFF.** Not taken: a Cloud Run cold start on a family's first view, and a second copy of the layout in Go templates.

**An automatic reply to the person who sent the request.** Not taken: the address is unverified, and the form would become a way to send mail to any address.

**A `noindex` request page.** Not taken: the link is the founder's reason for the feature.

## Consequences

- ADR-0048 and ADR-0015 each carry a dated pointer here. Neither decision is edited.
- `GLOSSARY.md` gains **Consultation Request** and **Request link**, and its notes on Engagement, Engagement Request, Client Field Template and Practice Page are amended so that they stay true. "Lead", "prospect" and "inquiry" stay avoided words.
- `docs/design/govuk-alignment.md` records the two departures, as decided and not yet built.
- `docs/marketing/message.md`'s "Intake forms" row carries a dated note; the row itself changes in the last slice.
- `docs/manifesto.md` gains no line: this ADR decides no value, and it is an exception to one.
- The seven build slices are sub-issues of #3169, in the order above.
- #3169's last acceptance criterion says the copy that a client "can't fill in an intake form" is changed where the feature makes it false. Under this ADR the feature does not make that sentence false; the criterion is met by the copy changes listed above.
- A change to the 90 days, to who reads a request, to what the form asks, or to whether the page is indexed lands as an amendment here.
