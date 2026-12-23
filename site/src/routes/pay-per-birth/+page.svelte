<!--
/pay-per-birth (#3088): the job page for a doula or an agency owner who
searches for how to pay for practice software without a monthly fee. Copy,
and why each line says what it says: docs/copy/pay-per-birth-page.md. The
founder rewrote it in his own voice when he read it aloud on 2026-12-10,
and it no longer carries message.md's fixed sentences.

The price is printed from the Terms in force (#1841), never typed, so a
rise changes this page with no edit to it. The waitlist card is the home
page's own: DoulaCloud opens in January 2027, and the one ask until then is
to put a name down.
-->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import PriceBill from '#lib/components/PriceBill.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import page from './search.js';

	const version = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(version);
	const nothing = creditPriceForCopy(version, 0);
	const twoCredits = creditPriceForCopy(version, 2);
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			{PRODUCT_NAME} is software for running a doula practice. {price} for each birth you take on. If you
			don't take on anyone that month, you won't be charged.
		</p>
		<p>{PRODUCT_NAME} opens in January 2027.</p>
	{/snippet}
	{#snippet aside()}<PriceBill {price} {nothing} />{/snippet}

	<EntrySection heading={`What ${price} buys`}>
		<p>
			Each birth you take on uses one Credit, and a Credit is {price}. One Credit covers that birth,
			with the visits before and after it.
		</p>
		<p>
			You use the Credit the day you start work with a client. If a client comes back for another
			baby, that's a new Credit. Twins are one birth, so that's one Credit. Postpartum care you sell
			and start on its own is a new Credit too.
		</p>
		<p>Sales tax is added where it applies.</p>
	</EntrySection>

	<EntrySection heading="Buying Credits">
		<p>
			Buy Credits whenever you need them, one at a time or a few at once. I won't charge your card
			unless you buy one.
		</p>
		<p>
			Say you take on two births in a month once your first three are used. That's two Credits, {twoCredits}.
		</p>
	</EntrySection>

	<EntrySection heading="The price is flat">
		<p>
			It's {price} a birth whatever you charge. The price isn't a percentage of your fee.
		</p>
	</EntrySection>

	<EntrySection heading="Card payments">
		<p>
			When a client pays you by card, the card processor charges you
			<a href="https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral">its fee</a>.
		</p>
	</EntrySection>

	<EntrySection heading="Adding doulas to your practice">
		<p>
			The price is for each birth, so adding another doula to your practice doesn't change what you pay.
			Every feature is included.
		</p>
	</EntrySection>

	<EntrySection heading="Your first three births are free">
		<p>
			Every new practice starts with three Credits. You can set up your practice without a credit
			card, and I'll only ask for one when you buy your first Credit.
		</p>
	</EntrySection>

	<EntrySection heading="If you change your mind">
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you
			bought it. Just email me, you don't need a reason.
		</p>
		<p>
			I'm Mark. If you email <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>, you're emailing
			me.
		</p>
		<p>
			Credits never expire, and the three years only applies to refunds. Free Credits and Credits
			you've already used can't be refunded. The whole rule is on <a href="/support">the support page</a>.
		</p>
	</EntrySection>

	<WaitlistPanel>
		<p class="lead">Put your name down and I'll write to you when it opens.</p>
	</WaitlistPanel>
</SearchPageFrame>
