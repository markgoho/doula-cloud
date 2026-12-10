<!--
The home page (#284), word for word from docs/copy/home-page.md. The first
screen is the price as a bill; the screens under it are the product on
trunk with the demo Practice's made-up names.
-->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { APP_ORIGIN, PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { homeStructuredDataTag } from '#lib/structuredData.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const nothing = creditPriceForCopy(terms, 0);
	const signup = `${APP_ORIGIN}/signup`;
	const structuredData = homeStructuredDataTag();
	const headline = 'I built software for running a doula practice. You pay for each client, not each month.';
	const priceLine = `${price} for each client you take on. Your first three are free, and I don't ask for a card until you buy.`;

	const does = [
		['Contracts', 'You write your contract once, and each client signs it online.'],
		['Birth plans', 'You write the birth plan, and your client downloads it as a PDF.'],
		['Visits', 'You schedule each visit and keep notes on it.'],
		['On call', "For each birth, you see who's on call and which days nobody is."],
		['Messages', 'You and your client write to each other in one thread.'],
		['Invoices', 'Your client pays your invoice by card, and the money goes to your Stripe account.'],
		[
			"Your client's side",
			'Your client signs in from a link in an email and sees the contract, birth plan, visits, messages and invoices.'
		],
		[
			'Working with other doulas',
			'You ask another doula in your practice to take a client, and that doula accepts or declines.'
		]
	];
</script>

<svelte:head>
	<title>{PRODUCT_NAME}: software for running a doula practice</title>
	<link rel="canonical" href="{SITE_ORIGIN}/" />
	<meta
		name="description"
		content="{PRODUCT_NAME} is software for running a doula practice. You pay {price} for each client you take on, and nothing in a month when you take on none."
	/>
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{SITE_ORIGIN}/" />
	<meta property="og:title" content={headline} />
	<meta property="og:description" content={priceLine} />
	<meta property="og:image" content="{SITE_ORIGIN}/social-card.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="{PRODUCT_NAME}. {headline}" />
	<meta name="twitter:card" content="summary_large_image" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
	{@html structuredData}
	<!-- Pirsch's tag, verbatim from #392 (ADR-0016, ADR-0046). -->
	<script defer src="https://api.pirsch.io/pa.js" id="pianjs" data-code="MbvnhdqLauluFOdAKiUtNuHisLThCYam"></script>
</svelte:head>

<MarketingPage>
	<section class="first">
		<stack-l class="pitch">
			<h1>{headline}</h1>
			<p class="lead">{priceLine}</p>
			<p>It keeps each client's contract, birth plan, visits, messages and invoices.</p>
			<a class="start" href={signup}>Start</a>
			<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
		</stack-l>
		<div class="bill">
			<PriceBill {price} {nothing} />
		</div>
	</section>

	<section class="does">
		<h2>What {PRODUCT_NAME} does</h2>
		<div class="screens">
			<picture class="desk">
				<source srcset="/screens/record-dark.png" media="(prefers-color-scheme: dark)" />
				<img
					src="/screens/record.png"
					width="2400"
					height="1520"
					alt="One client's record in {PRODUCT_NAME}, on a computer."
				/>
			</picture>
			<picture class="phone">
				<source srcset="/screens/client-dark.png" media="(prefers-color-scheme: dark)" />
				<img
					src="/screens/client.png"
					width="780"
					height="1560"
					loading="lazy"
					alt="What that client sees, on a phone."
				/>
			</picture>
		</div>
		<dl>
			{#each does as [label, sentence] (label)}
				<div>
					<dt>{label}</dt>
					<dd>{sentence}</dd>
				</div>
			{/each}
		</dl>
	</section>

	<EntrySection heading="What {PRODUCT_NAME} costs">
		<p>A Credit is {price}. One Credit covers your work with one client for one baby.</p>
		<p>
			You use a Credit when you start work with a client. There's no subscription, so in a month when you take on no
			new client, you pay nothing.
		</p>
		<p>Sales tax is added where it applies.</p>
		<p><a href="/pricing">Pricing</a></p>
	</EntrySection>

	<EntrySection heading="Refunds">
		<p>
			I'll refund any Credit you've bought and not used, for three years from the day you bought it. To ask, email
			me. I don't need a reason.
		</p>
		<p>The three years is for the refund. Credits don't expire.</p>
	</EntrySection>

	<EntrySection heading="How you start">
		<ol>
			<li>Set up your practice. You don't need a card.</li>
			<li>Add a client.</li>
			<li>Start work with that client. Your first three are free.</li>
		</ol>
		<a class="start" href={signup}>Start</a>
	</EntrySection>

	<EntrySection heading="What {PRODUCT_NAME} doesn't have">
		<p>
			{PRODUCT_NAME} has no page where a client books a visit, no intake form a client fills in, and no app in an app
			store. It runs in the browser, on your phone or your computer.
		</p>
	</EntrySection>

	<EntrySection heading="Beta">
		<p>{PRODUCT_NAME} is in Beta. I'm still changing it, so if something breaks, email me.</p>
	</EntrySection>

	<EntrySection heading="Who built {PRODUCT_NAME}">
		<p>
			I'm Mark. I built {PRODUCT_NAME} in Rochester, New York. It opened in January 2027. If you email hello@doula.cloud,
			you're emailing me.
		</p>
		<p>
			I built this because I want you to be able to focus more on caring for your clients, and spend less time keeping
			records, chasing down invoices, and doing clerical work.
		</p>
	</EntrySection>

	<EntrySection heading="If you leave">
		<p>You can download everything and delete your practice yourself, without a call.</p>
	</EntrySection>

	<section class="last">
		<stack-l>
			<h2>Set up your practice</h2>
			<p>
				You don't need a card, and your first three clients are free. {PRODUCT_NAME} is for practices in the United States.
			</p>
			<a class="start" href={signup}>Start</a>
			<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
		</stack-l>
	</section>
</MarketingPage>

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.does {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	.does {
		container: does / inline-size;
	}

	.screens {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-6);
		align-items: flex-end;
	}

	.phone {
		order: -1;
	}

	@container does (min-width: 48rem) {
		.phone {
			order: 0;
		}
	}

	.desk {
		flex: 4 1 30rem;
	}

	.phone {
		flex: 1 1 12rem;
		max-inline-size: 32ch;
	}

	.screens picture {
		overflow: hidden;
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
	}

	.screens img {
		display: block;
		inline-size: 100%;
		max-inline-size: none;
		block-size: auto;
	}

	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 30rem), 1fr));
		column-gap: var(--space-10);
	}

	dl div {
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: var(--space-1) var(--space-4);
		padding-block: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	dt {
		flex: 1 1 9rem;
		font-weight: var(--text-subheading-weight);
	}

	dd {
		flex: 3 1 16rem;
		margin-inline-start: 0;
		color: var(--color-on-surface-variant);
	}

	ol {
		padding-inline-start: var(--space-5);
		list-style: decimal;
	}

	.last {
		padding: var(--space-8);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background: var(--color-surface-bright);
	}
</style>
