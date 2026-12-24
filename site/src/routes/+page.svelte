<!--
The home page (#284), from docs/copy/home-page.md, before DoulaCloud opens:
the receipt first, then what it does and costs. The pre-launch lines that
differ from that document are listed in its "Before DoulaCloud opens"
section. Signup is not open, so each ask is the waitlist form (#358), which
is the one section the page's buttons go to.

The root is indexable (#368) and names itself canonical (#3066): the two
agree, and the canonical folds UTM-tagged links into one URL.
-->
<script lang="ts">
	import EntryPoint from '../../prototype-ask/EntryPoint.svelte'; // PROTOTYPE (#4427)
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { homeStructuredData, structuredDataTag } from '#lib/structuredData.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const nothing = creditPriceForCopy(terms, 0);
	const structuredData = structuredDataTag(homeStructuredData());
	const headline = 'I built software for running a doula practice. You pay for each birth, not each month.';
	const priceLine = `${price} for each birth you take on. Your first three are free. I don't ask for a card until you buy.`;

	const does = [
		['Contracts', 'You write your contract once, and each client signs it online.'],
		['Birth plans', 'You write the birth plan, and your client downloads it as a PDF.'],
		['Visits', 'You schedule each visit and keep notes on it.'],
		['On call', "For each birth, you see who's on call and which days nobody is."],
		['Messages', 'You and your client write to each other in one thread.'],
		['Invoices', 'Your client pays your invoice by card or from a bank account, and the money goes to your Stripe account.'],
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
		content="{PRODUCT_NAME} is software for running a doula practice. {price} for each birth you take on. If you don't take on anyone in a month, you won't be charged."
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
	<!-- PROTOTYPE (#4427): the analytics tag is out, so a review counts no visit. -->
</svelte:head>

<MarketingPage>
	<section class="first">
		<stack-l class="pitch">
			<p class="eyebrow">Coming January 2027</p>
			<h1>{headline}</h1>
			<p class="lead">{priceLine}</p>
			<p>It keeps each client's contract, birth plan, visits, messages and invoices.</p>
			<a class="start" href="#waitlist">Join the waitlist</a>
			<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
		</stack-l>
		<div class="bill">
			<PriceBill {price} {nothing} />
		</div>
		<div class="record">
			<picture>
				<source
					media="(min-width: 40rem) and (prefers-color-scheme: dark)"
					srcset="/record/record-wide-dark.avif"
					type="image/avif"
					width="1000"
					height="725"
				/>
				<source
					media="(min-width: 40rem) and (prefers-color-scheme: dark)"
					srcset="/record/record-wide-dark.webp"
					type="image/webp"
					width="1000"
					height="725"
				/>
				<source
					media="(min-width: 40rem) and (prefers-color-scheme: dark)"
					srcset="/record/record-wide-dark.png"
					width="1000"
					height="725"
				/>
				<source
					media="(min-width: 40rem)"
					srcset="/record/record-wide-light.avif"
					type="image/avif"
					width="1000"
					height="725"
				/>
				<source
					media="(min-width: 40rem)"
					srcset="/record/record-wide-light.webp"
					type="image/webp"
					width="1000"
					height="725"
				/>
				<source media="(min-width: 40rem)" srcset="/record/record-wide-light.png" width="1000" height="725" />
				<source
					media="(prefers-color-scheme: dark)"
					srcset="/record/record-phone-dark.avif"
					type="image/avif"
					width="310"
					height="720"
				/>
				<source
					media="(prefers-color-scheme: dark)"
					srcset="/record/record-phone-dark.webp"
					type="image/webp"
					width="310"
					height="720"
				/>
				<source media="(prefers-color-scheme: dark)" srcset="/record/record-phone-dark.png" width="310" height="720" />
				<source srcset="/record/record-phone-light.avif" type="image/avif" width="310" height="720" />
				<source srcset="/record/record-phone-light.webp" type="image/webp" width="310" height="720" />
				<img
					src="/record/record-phone-light.png"
					width="310"
					height="720"
					alt="A client's record in DoulaCloud: Millie Boyd, 37 weeks, due Jan 4, with the phone number, next visit, invoice, contract and birth plan together."
				/>
			</picture>
		</div>
	</section>

	<div id="waitlist">
		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</div>

	<section class="does">
		<h2>What {PRODUCT_NAME} does</h2>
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
		<p>A Credit is {price}. One Credit covers one birth, with the visits before and after it.</p>
		<p>
			You use a Credit when you start work with a client. There's no subscription, so in a month when you don't take on
			anyone, you pay nothing.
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
			<li>Start work with that client. Your first three births are free.</li>
		</ol>
		<a class="start" href="#waitlist">Join the waitlist</a>
	</EntrySection>

	<EntrySection heading="What {PRODUCT_NAME} doesn't have">
		<p>
			{PRODUCT_NAME} has no page where a client books a visit, no intake form a client fills in, and no app in an app
			store. It runs in the browser, on your phone or your computer.
		</p>
	</EntrySection>

	<EntryPoint
		heading="Ask about DoulaCloud"
		questions={['Does it do birth plans?', 'Can my second doula share on-call?', 'Can I get my data out if I leave?']}
	/>

	<EntrySection heading="Beta">
		<p>
			{PRODUCT_NAME} opens in January 2027 as a beta. Things will change as I hear from doulas, so if something doesn't
			work the way you'd expect, email me.
		</p>
	</EntrySection>

	<EntrySection heading="Who built {PRODUCT_NAME}">
		<p>
			I'm Mark. I built {PRODUCT_NAME} in Rochester, New York. It opens in January 2027. If you email hello@doula.cloud,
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

	<section class="last stack-l">
		<p class="lead">
			You don't need a card, and your first three births are free. {PRODUCT_NAME} is for practices in the United
			States.
		</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
		<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
	</section>
</MarketingPage>

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.eyebrow {
		color: var(--color-on-primary-container);
		font-weight: var(--font-weight-semibold);
	}

	.record {
		flex: 1 1 100%;
		display: flex;
		justify-content: center;
		padding: clamp(var(--space-2), 3cqi, var(--space-5));
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	.record img {
		display: block;
		inline-size: 100%;
		block-size: auto;
		/* tokens:ignore -- the wide picture's own width at 2x, 1000px */
		max-inline-size: 62.5rem;
	}

	.does {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(30 * var(--digit-width))), 1fr));
		gap: var(--space-4);
	}

	dl div {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	dt {
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
	}

	dd {
		margin-inline-start: 0;
		color: var(--color-on-surface-variant);
	}

	ol {
		padding-inline-start: var(--space-5);
		list-style: decimal;
	}

	.last {
		padding: var(--space-10) clamp(var(--space-5), 4cqi, var(--space-12));
		border-radius: var(--radius-panel);
		background-color: var(--color-primary-container);
	}

	.last :global(a:not(.start)) {
		color: var(--color-on-primary-container);
	}
</style>
