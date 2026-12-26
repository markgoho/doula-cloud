<!-- The pricing page (#284), word for word from docs/copy/pricing-page.md. -->
<script lang="ts">
	import AskLine from '#lib/components/AskLine.svelte';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MedicaidBilling from '#lib/components/MedicaidBilling.svelte';
	import MarketingPage from '#lib/components/MarketingPage.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import WaysIn from '#lib/components/WaysIn.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { formatPageTitle, PRODUCT_NAME, SITE_ORIGIN } from '#lib/product.js';
	import { plainPageStructuredData, structuredDataTag } from '#lib/structuredData.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const nothing = creditPriceForCopy(terms, 0);
	const title = `What ${PRODUCT_NAME} costs`;
	const description = `${price} for each birth you take on. Your first three are free. There's no monthly fee.`;
	const structuredData = structuredDataTag(plainPageStructuredData({ path: '/pricing', title, description }));
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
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
			<h1>{price} a birth, and your first three are free</h1>
			<p class="lead">
				There's no monthly fee and no plan to pick. You pay when you take on a birth, and not in a month when you
				don't take on anyone.
			</p>
			<p>
				{PRODUCT_NAME} is software for running a doula practice in the United States, and it opens in January 2027.
				<a href="/">What it does</a>
			</p>
			<a class="start" href="#waitlist">Join the waitlist</a>
		</stack-l>
		<div class="bill">
			<PriceBill {price} {nothing} />
		</div>
	</section>

	<EntrySection heading="What {price} covers">
		<p>
			A Credit is {price}. One Credit covers one birth, with the visits before and after it. Sales tax is added
			where it applies.
		</p>
		<p>Each of these is one Credit:</p>
		<ul class="prose-list">
			<li>
				<strong>Birth care.</strong> It starts when you're hired and goes through your last visit after the birth.
			</li>
			<li>
				<strong>Birth care and postpartum care.</strong> Put both in one contract, or add the postpartum care to it
				later, even if your visits had ended. Your client signs for the added care online. Add it within a year of the
				birth, and it's all one Credit.
			</li>
			<li>
				<strong>Postpartum care on its own.</strong> You start after the birth, for as many visits, weeks or hours as you
				and your client agree on. Adding more later doesn't use
				another Credit, up to a year after the birth.
			</li>
		</ul>
		<p>
			More visits don't cost extra, and twins count as one birth.
		</p>
		<p>
			You choose how many weeks your care usually runs after a birth, and you can set a different number for one client. Nothing closes after that, so you can still message and invoice your client.
		</p>
		<p>
			Adding a client is free, so you can add someone who's still deciding. Once you're hired, you add the birth or the
			postpartum care, and you use the Credit that day, even if the birth is months away.
		</p>
		<p>
			Adding another doula to your practice doesn't change what you pay, and neither does what you charge. Every feature is included, from the contract and the birth plan to invoices.
		</p>
	</EntrySection>

	<EntrySection heading="When it's another {price}">
		<p>A past client's next baby uses another Credit. If you're partway through with a client when you join, adding that care uses a Credit too.</p>
		<AskLine line="ask-counts" />
	</EntrySection>

	<EntrySection heading="Your first three births are free">
		<p>
			A new practice starts with three free Credits. You can use them for births or for postpartum care on its
			own. I'll only ask for a credit card when you buy your first Credit.
		</p>
	</EntrySection>

	<EntrySection heading="What a year costs">
		<p>
			Six births is {creditPriceForCopy(terms, 6)}. Twelve is {creditPriceForCopy(terms, 12)}. In your first year, take {creditPriceForCopy(terms, 3)} off, because three are free.
		</p>
		<p>
			An agency with 40 births a year pays {creditPriceForCopy(terms, 40)}, whether it has two doulas or fourteen.
		</p>
		<p>
			You buy Credits when you need them, one at a time or a few at once. I won't charge your card unless you buy
			one.
		</p>
		<p>
			<a href="/compare">DoulaCloud compared with other tools</a>
		</p>
	</EntrySection>

	<MedicaidBilling />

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

	<EntrySection heading="If you change your mind">
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email
			me, you don't need a reason.
		</p>
		<p>The three years is for the refund. Credits don't expire.</p>
		<p>
			Free Credits can't be refunded, and neither can a Credit you've used. The rule is on
			<a href="/support">the support page</a>.
		</p>
		<p>
			You can download everything and delete your practice yourself, without a call. If you want a refund, ask
			before you delete.
		</p>
	</EntrySection>

	<WaysIn page="/pricing" />

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens,
				you can set up your practice without a credit card.
			</p>
			<p>Or write to me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.</p>
		</WaitlistPanel>
	</div>
</MarketingPage>
