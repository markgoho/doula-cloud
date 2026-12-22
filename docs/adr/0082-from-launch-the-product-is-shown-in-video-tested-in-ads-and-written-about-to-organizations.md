# From launch, the product is shown in video, tested in ads, and written about to organizations

[ADR-0044](0044-the-founder-goes-where-doulas-already-gather-and-the-site-is-arrived-at.md) runs two channels through January, buys presence and no advertising before launch, lets the first product-name post be launch week's, and writes to nobody cold. On 2026-12-22 the founder asked for a plan that makes as many doulas across the United States as possible aware of DoulaCloud for under $500, read it, and approved it with changes. The plan is [`docs/marketing/channel-plan.md`](../marketing/channel-plan.md). This ADR records what it changes.

**From launch day, DoulaCloud posts under its own name on four platforms, runs a first small ad test, and writes once to an association. Every one of them says what DoulaCloud is first.**

## The decision

### Four accounts post from launch day

Instagram, TikTok, Facebook and YouTube each get the same three videos a week. This supersedes "Two channels through January, one per target" from launch day. The founder in person in Rochester and Doula Office Hours both continue, and the visits come first when time is short.

### A first ad test, with a ceiling

Google Search gets $150. Facebook and Instagram get $60, and $140 more only if a Practice created from that test is in January's counts on February 1. ADR-0044 already allowed a paid test after launch, so this uses that permission and does not change it. There are no pixels and no split test: one ad on each, one page behind each ([ADR-0016](0016-teaser-analytics-are-cookieless-and-the-channel-rides-on-the-form.md), [ADR-0046](0046-the-product-counts-what-a-practice-did-and-never-who-she-is.md)).

### One personal email to an organization

The founder may write once, personally, to a doula association, a group's administrators, or a podcast. Podcasts wait until Practices are using DoulaCloud with real Clients: the founder does not expect an invitation before then. This narrows "No cold email" to individual doulas: nobody on a directory, a register or an attendee list gets one.

### DoulaCloud comes first

Every email, post, ad and video says what DoulaCloud is before it offers anything else. The Medicaid pages are a free extra, named after it. The founder's reason: an email that offers a Medicaid tool and then mentions DoulaCloud at the end reads as if the first part were the excuse for the second.

### Generated people may appear in a video

The founder has no means to film, so Kling generates the people and the places. Three rules hold:

- **No generated person says or implies that they use or like DoulaCloud.** The words on screen are the founder's. [ADR-0047](0047-a-doula-sees-what-moves-her-and-her-own-words-do-the-moving.md) already refuses a claim in the voice of a doula who did not make it, and the FTC's rule on [consumer reviews and testimonials](https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers) bars a testimonial from a person who does not exist.
- **A DoulaCloud screen in a video is a recording of the real app** with invented Clients.
- **The platform's AI label is on** wherever a clip was generated.

## What was considered instead

- **Scenery only, with no generated people.** Recommended by the agent and refused by the founder: whether people appear is the founder's judgment, and videos without them leave out the work.
- **Leading with Medicaid rates.** Recommended and refused, for the reason above.
- **TikTok ads.** Refused: the minimum is above $50 a day for a campaign.
- **An ad pixel.** Refused: it would tell an ad company who visits a site about birth work.
- **Paid creators.** Refused: ADR-0047 pays nobody for a recommendation.

## Consequences

- A link goes out only after signup records its source ([#1393](https://github.com/markgoho/doula-cloud/issues/1393)).
- The site carries an arriving visitor's `utm_*` values from page to page and to signup with one first-party script, so the Privacy Policy gains a version.
- Signups by source are read once a month, after the month ends, as ADR-0046 and [ADR-0062](0062-the-platform-operator-works-in-a-separate-app-at-ops-doula-cloud-with-its-own-service-and-database-role.md) say.
- ADR-0044 is marked where this supersedes it. Every other position there stands.
