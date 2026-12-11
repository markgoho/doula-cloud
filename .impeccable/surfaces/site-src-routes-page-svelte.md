---
version: 1
slug: "site-src-routes-page-svelte"
primary_target: "site/src/routes/+page.svelte"
related_targets: ["site/src/routes/pricing/+page.svelte","site/src/lib/components/MarketingPage.svelte"]
---

# Site home page (and /pricing, which inherits the frame)

Scope: `site/` marketing home, mode Persuade. An extension of the Staff app's world (DESIGN.md, docs/marketing/brand.md); no second identity.

Audience and job: a doula deciding whether to sign up. One action: Start. Copy is fixed in docs/copy/home-page.md and docs/copy/pricing-page.md; the build writes no sentence beyond the bill's row labels and image alt text, which go through copy review. No JavaScript, tokens only, intrinsic from 320px, no testimonials, no brighter button, no pop-up (ADR-0047, ADR-0024).

Founder's complaint this answers: the draft read as generated because nothing on it was real and the layout was a stack of headed paragraphs.

## Direction contract

THESIS: The price is the page. The first screen is the bill a doula would get, row by row. It refuses the centered headline over a stack of headed paragraphs, and the three-card feature grid.

OWN-WORLD: The Staff app's own ledger: Working Ground page, a Card White sheet declared by a 1px hairline, 8px radius, no shadow, Hanken Grotesk 400 to 600, tabular figures ending on one right edge, ink amounts, one blue spent on links and Start. No caps, nothing under 16px.

STORY: The visitor sees software for a doula practice, reads that three clients cost $0 and the next costs $20, and that an empty month costs $0; then sees the real product, then who built it; then presses Start.

FIRST VIEWPORT: Header (mark, name, Pricing, Sign in, Start). Left column: the headline at display size, the fixed price line, the "It keeps" line, Start, the mail line. Right column: the bill, a real table as tall as the column, every row the same anatomy (label left, amount right in one large tabular size), sales tax as its foot. Under about 53rem of container the bill drops below Start.

FORM: The bill, second of the three dealt structures (lead was both sides of one client). seed:29314278284b50c6. Signature: the ruled bill with amounts on one edge, repeated as the form of the pricing page's arithmetic. Motion: none; the site ships no script and the bill is static.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Bill row labels and screenshot alt text are new copy: pass one (fresh agent), then the founder reads them on the rendered page.
- Founder's photo: placeholder until he sends one.
- App address for Start and Sign in (doula-cloud-app.web.app today).
