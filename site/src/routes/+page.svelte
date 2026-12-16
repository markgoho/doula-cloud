<!--
The pre-launch teaser (#358): a signed letter beside a card. Copy word for
word from the copy revision on #362; the look is the brand sheet's
(docs/marketing/brand.md), not the #362 prototype's.

The letter comes first in the source, so a screen reader meets the note
before the form. The card sits beside it while there is room for both and
drops under it when there is not; nothing here measures the viewport
(ADR-0024).

The root is indexable (#368) and names itself canonical (#3066): the two
agree, and the canonical folds UTM-tagged links into one URL.
-->
<script lang="ts">
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { homeStructuredDataTag } from '#lib/structuredData.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';

	const title = `${PRODUCT_NAME}: software for running a doula practice`;
	const structuredData = homeStructuredDataTag();
	const headline = "I'm building the thing you keep rebuilding in a spreadsheet.";
	const description = `${headline} ${PRODUCT_NAME} opens in January 2027.`;
</script>

<svelte:head>
	<title>{title}</title>
	<link rel="canonical" href="{SITE_ORIGIN}/" />
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{SITE_ORIGIN}/" />
	<meta property="og:title" content={headline} />
	<meta property="og:description" content="{PRODUCT_NAME} opens in January 2027." />
	<meta property="og:image" content="{SITE_ORIGIN}/social-card.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta
		property="og:image:alt"
		content="Doula. Scheduler. Bookkeeper. Contract writer. The last three are struck through: I'm building the other three."
	/>
	<meta name="twitter:card" content="summary_large_image" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
	{@html structuredData}
	<!-- Pirsch's tag, verbatim from #392. ADR-0016 allows it on this page only. If it is blocked, the signup still works. -->
	<script defer src="https://api.pirsch.io/pa.js" id="pianjs" data-code="MbvnhdqLauluFOdAKiUtNuHisLThCYam"></script>
</svelte:head>

<main>
	<div class="hero">
		<article class="letter stack-l">
			<p class="eyebrow">Coming January 2027</p>
			<h1>{headline}</h1>
			<p>
				If you do this work, you already know where the hours go. Chasing a signature. Remembering who
				is due when. Working out what you're owed, in a spreadsheet only you understand.
			</p>
			<p>
				{PRODUCT_NAME} is one place for all of it, whether it's just you or a dozen doulas. It opens in
				January 2027. It's not ready yet, and I'd rather tell you that than show you a demo.
			</p>
			<p>Put your name down and I'll write to you when it opens.</p>
			<p class="signature">Mark<br /><span>Building {PRODUCT_NAME}</span></p>
		</article>

		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</div>
</main>

<style>
	main {
		padding-block: var(--space-4) var(--space-8);
		padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2);
	}

	/* The sidebar pattern with the sidebar second in the source: the card
	   takes a basis of its own and the letter takes the rest, until the
	   letter would fall under half the row, and then the card wraps under
	   it. */
	.hero {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-10) var(--space-12);
		align-items: center;
		padding: var(--space-12) clamp(var(--space-5), 4cqi, var(--space-12));
		border-radius: var(--radius-panel);
		background-color: var(--color-primary-container);
	}

	.letter {
		flex-basis: 0;
		flex-grow: 999;
		min-inline-size: min(100%, 55%);
		max-inline-size: var(--measure);
	}

	.hero > :global(.card) {
		/* tokens:ignore -- the card's own share of the row beside the
		   letter's measure, which belongs to this one hero and is no
		   length the system reuses. */
		flex-basis: 22rem;
		flex-grow: 1;
	}

	.eyebrow {
		color: var(--color-on-primary-container);
		font-size: var(--text-label-size);
		font-weight: var(--font-weight-semibold);
		letter-spacing: var(--text-meta-tracking);
	}

	h1 {
		/* tokens:ignore -- the hero headline's own size, past the display
		   step, which belongs to this one page and is no step the system
		   reuses. */
		font-size: clamp(2.44140625rem, 1.5rem + 3.6cqi, 4rem);
		font-weight: var(--text-display-weight);
		line-height: 1.08;
		letter-spacing: -0.035em;
		overflow-wrap: anywhere;
	}

	.signature {
		font-weight: var(--text-label-weight);
	}

	.signature span {
		color: var(--color-on-surface-variant);
		font-weight: normal;
	}

	.hero :global(a) {
		color: var(--color-on-primary-container);
	}
</style>
