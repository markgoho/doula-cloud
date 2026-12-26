<!--
/pay-per-birth (#3088): where the search ad lands. Written to a solo birth
doula who has looked at a subscription or pieced free tools together
(ADR-0088). Copy, and why each line says what it says:
docs/copy/pay-per-birth-page.md.

The price is printed from the Terms in force (#1841), never typed, so a
rise changes this page with no edit to it. The waitlist card is the home
page's own: DoulaCloud opens in January 2027, and the one ask until then is
to put a name down.
-->
<script lang="ts">
	import AskLine from '#lib/components/AskLine.svelte';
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
	const sixBirths = creditPriceForCopy(version, 6);
	const twelveBirths = creditPriceForCopy(version, 12);
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">A subscription charges you for August whether you worked in August or not.</p>
		<p class="lead">
			{PRODUCT_NAME} is {price} for each birth you take on. If you don't take on anyone that month, you won't be
			charged. Your first three births are free.
		</p>
		<p>{PRODUCT_NAME} opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}
	{#snippet aside()}<PriceBill {price} {nothing} />{/snippet}

	<EntrySection heading="Free tools work until you need one thing fast">
		<p>
			Maybe you skipped the subscription and pieced it together. The contract is in one app and the invoice is in
			another. The birth plan is a PDF in your email, and your notes are on paper.
		</p>
		<p>Then it's 3 a.m., your client is in labor, and you're looking for the birth plan.</p>
	</EntrySection>

	<EntrySection heading="Everything for one birth, together">
		<p>
			Each birth has one record, and you can open it on your phone. The contract, the birth plan, your visits and
			notes, the messages and the invoices are all on it.
		</p>
		<p>
			A backup who takes over has one screen to read: who's on call, new messages from your client, your notes from the
			last visit, and the birth plan. Your backup pays nothing to cover a birth for you, even if your backup runs a
			separate business.
		</p>
	</EntrySection>

	<EntrySection heading={`What ${price} buys`}>
		<p>
			A Credit is {price}. One Credit covers one birth, with the visits before and after it. Twins are one birth.
		</p>
		<p>
			You use the Credit the day you add a birth for a client who's hired you, even if the birth is months away. If you add postpartum care within a year of the birth, that birth's Credit still covers it. If a client comes back for another baby, that's a new
			Credit. If you only do the postpartum care, that's one Credit too.
		</p>
		<p>
			It's {price} a birth whatever you charge. Adding another doula to your practice doesn't change what you pay, and
			every feature is included.
		</p>
	</EntrySection>

	<EntrySection heading="Card fees and sales tax">
		<p>
			When a client pays you by card, the card processor charges you
			<a href="https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral">its fee</a>. Sales tax is added
			to a Credit where it applies.
		</p>
	</EntrySection>

	<EntrySection heading="What a year costs">
		<p>
			Count the births you took on last year and multiply by {price}. Six births is {sixBirths}. Twelve is
			{twelveBirths}.
		</p>
		<p>
			As far as I know, {PRODUCT_NAME} is the only doula software that charges by the birth.
		</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>
			{PRODUCT_NAME} doesn't send texts, remind a client about a late invoice, or sync with your calendar. A client
			can't book a visit or fill in an intake form.
		</p>
		<p>
			You can't import clients from a spreadsheet or another tool, so start with your next client. Adding a client you're already working with uses a Credit, so you may want to keep those clients where they are now.
		</p>
		<p>
			{PRODUCT_NAME} runs in the browser on your phone or your computer. There's no app in an app store.
		</p>
		<AskLine line="ask-needs" />
	</EntrySection>

	<EntrySection heading="If you change your mind">
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just email
			me, you don't need a reason.
		</p>
		<p>
			Credits never expire, and the three years only applies to refunds. Free Credits and Credits you've already used
			can't be refunded. The whole rule is on <a href="/support">the support page</a>.
		</p>
		<p>
			You can download everything and delete your practice yourself, without a call. If you want a refund, ask before
			you delete.
		</p>
	</EntrySection>

	<EntrySection heading="I'm Mark">
		<p>
			I built {PRODUCT_NAME} in Rochester, New York. If you email
			<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>, you're emailing me.
		</p>
	</EntrySection>

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when it opens. You can set up your practice without a credit card, and
				your first three births are free.
			</p>
		</WaitlistPanel>
	</div>
</SearchPageFrame>
