<!-- The pricing page (#284), word for word from docs/copy/pricing-page.md. -->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const nothing = creditPriceForCopy(terms, 0);
	const two = creditPriceForCopy(terms, 2);
	const title = `What ${PRODUCT_NAME} costs`;
	const description = `A ${PRODUCT_NAME} Credit is ${price} and covers your work with one client for one baby. There's no subscription, and a new practice starts with three free Credits.`;
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{SITE_ORIGIN}/pricing" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content="{SITE_ORIGIN}/social-card.png" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<MarketingPage>
	<section class="first">
		<stack-l class="pitch">
			<h1>{title}</h1>
			<p class="lead">A Credit is {price}. One Credit covers your work with one client for one baby.</p>
			<p>Sales tax is added where it applies.</p>
			<p>{PRODUCT_NAME} is software for running a doula practice. <a href="/">What it does</a></p>
		</stack-l>
		<div class="bill">
			<PriceBill {price} {nothing} />
		</div>
	</section>

	<EntrySection heading="When you use a Credit">
		<p>You use a Credit when you start work with a client. Adding a client costs nothing.</p>
		<p>
			One Credit covers the visits before the birth, the birth, and the visits after it. So a client you support
			through the birth and afterward is one Credit.
		</p>
		<p>
			If you sell postpartum care on its own and start it separately, that's a second Credit. A client who comes back
			for another baby is a new Credit.
		</p>
	</EntrySection>

	<EntrySection heading="A new practice gets three free Credits">
		<p>They're there when you start your practice. I don't ask for a card until you buy more.</p>
	</EntrySection>

	<EntrySection heading="There's no subscription">
		<p>You buy Credits when you want them, one or more at a time, and you're charged nothing in between.</p>
		<p>
			Once your free Credits are used, a month when you take on two clients costs {two}. A month when you take on none
			costs nothing.
		</p>
	</EntrySection>

	<EntrySection heading="Every feature is included">
		<p>There's one price and no plans.</p>
	</EntrySection>

	<EntrySection heading="The price is flat">
		<p>A Credit is {price} whatever you charge your client. The price isn't a percentage of your fee.</p>
	</EntrySection>

	<EntrySection heading="What your clients pay goes to you">
		<p>
			To take card payments, you connect your own Stripe account. When a client pays your invoice, the money goes
			there, and I take no part of it. Stripe charges you <a href="https://stripe.com/pricing">its fee</a> on each payment.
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
			I'll refund any Credit you've bought and not used, for three years from the day you bought it. To ask, email
			me. I don't need a reason.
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

	<EntrySection heading="Join the waitlist">
		<p>You don't need a card, and your first three Credits are free.</p>
		<a class="start" href="/#waitlist">Join the waitlist</a>
		<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
	</EntrySection>
</MarketingPage>
