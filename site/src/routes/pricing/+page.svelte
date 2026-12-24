<!-- The pricing page (#284), word for word from docs/copy/pricing-page.md. -->
<script lang="ts">
	import EntryPoint from '../../../prototype-ask/EntryPoint.svelte'; // PROTOTYPE (#4427)
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { plainPageStructuredData, structuredDataTag } from '#lib/structuredData.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const nothing = creditPriceForCopy(terms, 0);
	const two = creditPriceForCopy(terms, 2);
	const title = `What ${PRODUCT_NAME} costs`;
	const description = `${price} for each birth you take on. Your first three are free. There's no monthly fee.`;
	const structuredData = structuredDataTag(plainPageStructuredData({ path: '/pricing', title, description }));
</script>

<svelte:head>
	<title>{title}</title>
	<link rel="canonical" href="{SITE_ORIGIN}/pricing" />
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{SITE_ORIGIN}/pricing" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content="{SITE_ORIGIN}/social-card.png" />
	<meta name="twitter:card" content="summary_large_image" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- serializeForScript escapes every "<" -->
	{@html structuredData}
</svelte:head>

<MarketingPage>
	<section class="first">
		<stack-l class="pitch">
			<h1>{title}</h1>
			<p class="lead">A Credit is {price}. One Credit covers one birth, with the visits before and after it.</p>
			<p>Sales tax is added where it applies.</p>
			<p>{PRODUCT_NAME} is software for running a doula practice. <a href="/">What it does</a></p>
		</stack-l>
		<div class="bill">
			<PriceBill {price} {nothing} />
		</div>
	</section>

	<EntrySection heading="When you use a Credit">
		<p>Adding a client doesn't use a Credit. You use one when you start work with a client.</p>
		<p>Adding more visits doesn't cost extra. Twins are one birth, so that's one Credit.</p>
		<p>
			Postpartum care you sell on its own is {price} too. If you start it separately from a birth you took on, that's
			another {price}, even for the same baby. A past client's next baby is another {price}.
		</p>
	</EntrySection>

	<EntrySection heading="A new practice gets three free Credits">
		<p>
			They're there when you set up your practice. You can use them for births or for postpartum care on its own. I'll
			only ask for a credit card when you buy your first Credit.
		</p>
	</EntrySection>

	<EntrySection heading="Buying Credits">
		<p>Buy Credits whenever you need them, one at a time or a few at once. I won't charge your card unless you buy one.</p>
		<p>Say you take on two births in a month once your first three are used. That's two Credits, {two}.</p>
	</EntrySection>

	<EntrySection heading="Adding doulas to your practice">
		<p>The price is for each birth, so adding another doula to your practice doesn't change what you pay.</p>
	</EntrySection>

	<EntrySection heading="Every feature is included">
		<p>A Credit is the same price for every practice, and it includes every feature.</p>
	</EntrySection>

	<EntrySection heading="The price is flat">
		<p>A Credit is {price} whatever you charge your client. The price isn't a percentage of your fee.</p>
	</EntrySection>

	<EntrySection heading="What your clients pay goes to you">
		<p>
			To take card payments, you connect your own Stripe account. When a client pays your invoice, the money goes
			there, and I don't take any of it. Stripe charges you
			<a href="https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral">its fee</a> on each payment.
		</p>
	</EntrySection>

	<EntrySection heading="If the price goes up">
		<p>
			If the price of a Credit rises, I'll email you at least 60 days before, with the reason. A rise doesn't change
			Credits you've already bought.
		</p>
	</EntrySection>

	<EntrySection heading="Refunds">
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email
			me, you don't need a reason.
		</p>
		<p>The three years is for the refund. Credits don't expire.</p>
		<p>
			Free Credits can't be refunded, and neither can a Credit you've used. The rule is on
			<a href="/support">the support page</a>.
		</p>
	</EntrySection>

	<EntrySection heading="Where {PRODUCT_NAME} is offered">
		<p>{PRODUCT_NAME} is for practices in the United States.</p>
	</EntrySection>

	<EntryPoint
		heading="Ask about the price"
		questions={['What counts as a birth?', 'Do I pay in a month with no births?', 'Can I get a refund?']}
	/>

	<EntrySection heading="Join the waitlist">
		<p>You don't need a card, and your first three Credits are free.</p>
		<a class="start" href="/#waitlist">Join the waitlist</a>
		<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
	</EntrySection>
</MarketingPage>
