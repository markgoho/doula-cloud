<!--
/postpartum-doula-hours: written to a postpartum doula who sells care by
the hour (ADR-0088). Copy, each fact and where it was read:
docs/copy/postpartum-doula-hours.md.

The price is printed from the Terms in force (#1841), never typed.
-->
<script lang="ts">
	import AskLine from '#lib/components/AskLine.svelte';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import page from './search.js';

	const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			It's 6 a.m. and you're in the car, adding up the nights on your phone. The family bought 80 hours. One night
			ended early, and you can't remember if you counted it.
		</p>
		<p class="lead">
			In {PRODUCT_NAME}, you record how long each night was. The hours left go down, and your client sees the same
			number you do.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="Agree on the hours first">
		<p>
			You set your rate for an hour, and a different one for overnight if you charge more for nights. Put 80
			overnight hours in the contract, and {PRODUCT_NAME} works out the price.
		</p>
		<p>
			Your client reads the hours, the rate and the price, and signs online. You don't need a due date to start.
		</p>
		<p>
			You choose how many weeks your care usually runs after a birth, and you can set a different number for one client. You can keep messaging and invoicing after that.
		</p>
		<p>
			{PRODUCT_NAME} suggests contract wording for your shortest shift, the notice you need to change a shift, and a baby
			who comes early or late. You can change any of it.
		</p>
	</EntrySection>

	<EntrySection heading="Before you drive home">
		<p>
			Open the night on your phone, put in how long you were there, and write your notes. If the family needs
			something for the day, send it as a message. Your client can't read your notes.
		</p>
		<p>You can add a week of nights at once, such as Monday, Wednesday and Friday from 10 p.m. to 6 a.m.</p>
	</EntrySection>

	<EntrySection heading="When the hours run low">
		<p>
			Your client can see how long each night was and how many hours are left, so asking about more hours doesn't come out of nowhere. You add the hours, and your
			client signs for them online. The price doesn't change until then.
		</p>
	</EntrySection>

	<EntrySection heading="Bill for the nights you worked">
		<p>
			If the family pays up front, send one invoice when the contract is signed. If you bill as you go, an invoice can fill itself in from the nights you haven't billed yet, at the rate in the contract. If you
			forgot to say how long a night was, {PRODUCT_NAME} lists it before you send the invoice.
		</p>
		<p>
			Your client pays by card or from a bank account, and the money goes to your own Stripe account.
			{PRODUCT_NAME} doesn't take a cut. Stripe charges you
			<a href="https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral">its fee</a> on each payment.
		</p>
		<p>
			If your client pays by check, cash or a transfer straight to you, you record it and the invoice is marked paid.
		</p>
	</EntrySection>

	<EntrySection heading="Your house notes">
		<p>
			{PRODUCT_NAME} calls these the care plan. It starts with getting in, the family's support people and special requests. You add your own questions, such as how the baby eats and who to wake. If another doula in your practice takes a night, that doula reads the care plan and your last
			notes on one screen.
		</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>The hours left only change when you record a night. The calendar doesn't count them for you. If the baby comes late, you move the nights yourself, one at a time.</p>
		<p>
			{PRODUCT_NAME} doesn't refund hours nobody used. You and your client settle that. It doesn't send texts or
			remind a client about a late invoice, and it doesn't track who's on call for postpartum care.
		</p>
		<AskLine line="ask-needs" />
	</EntrySection>

	<EntrySection heading="What it costs">
		<p>
			Postpartum care you sell on its own is {price}, however many weeks or hours it runs. That's one Credit, and your first three Credits are free. There's no monthly fee, and sales tax is added where it applies.
		</p>
		<p>
			If your practice took on the birth too, it's {price} for both. You can add the postpartum care up to a year after the birth, and your client signs for it online.
		</p>
		<p>If you leave, you can download everything and delete your practice yourself.</p>
		<p><a href="/pricing">Pricing</a></p>
	</EntrySection>

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens,
				you can set up your practice without a credit card.
			</p>
		</WaitlistPanel>
	</div>
</SearchPageFrame>
