<!--
/doula-payment-schedule: written to a solo birth doula who hates asking
for money (ADR-0088). Copy, each fact and where it was read:
docs/copy/doula-payment-schedule.md.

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
			You typed the text about the balance at 11 p.m., and then you deleted it. You'll see your client on
			Thursday, so you'll bring it up then.
		</p>
		<p class="lead">
			It's easier to talk about money once, on the day you both sign. That day, you set every payment in {PRODUCT_NAME}, and when each one is due. Your client gets one email about all of them.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="Ask once, at the start">
		<p>
			Money is hardest to bring up a few weeks before the birth, with someone whose living room you've been sitting in. 
		</p>
		<p>
			Many doulas ask for a retainer when the contract is signed, and the rest between 34 and 38 weeks.
		</p>
		<p>
			Say your fee is $1,200. You could set $400 due now and $800 due at 36 weeks. {PRODUCT_NAME} uses the due
			date to work out which day that is.
		</p>
		<p>
			You can set 2 to 12 payments for a birth, each due on a date or in a week of pregnancy, from 20 weeks to
			42. Each one is its own invoice, next to the contract and the birth plan.
		</p>
	</EntrySection>

	<EntrySection heading="When a payment is late">
		<p>When you sign in, the first screen lists late invoices and how many days late each one is.</p>
		<p>
			{PRODUCT_NAME} doesn't send your client a reminder, before the due day or after it. You'd still write that text yourself. Your client will already have the amount and the day it was due.
		</p>
	</EntrySection>

	<EntrySection heading="What your client gets">
		<p>
			Your client gets one email with a link to the new invoices, and signs in to see each amount and the day
			it's due. Your client pays there, by card or from a bank account.
		</p>
		<p>
			The email doesn't give the amount or your name, in case someone else reads it. Tell your client to expect
			an email from {PRODUCT_NAME}.
		</p>
	</EntrySection>

	<EntrySection heading="Where the money goes">
		<p>
			What your client pays in {PRODUCT_NAME} goes to your own Stripe account. You connect it once, and Stripe
			asks about your business and checks it before you can take payments. {PRODUCT_NAME} doesn't take a cut.
			Stripe charges you <a href="https://stripe.com/pricing?utm_source=doula.cloud&utm_medium=referral">its
			fee</a> on each payment.
		</p>
		<p>
			If a client pays you another way, by check, cash or a transfer straight to you, you record it and the
			invoice is marked paid.
		</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>
			{PRODUCT_NAME} doesn't charge a saved card on the due date. Your client opens the invoice and pays it.
		</p>
		<p>Your client can't pay part of an invoice. For smaller payments, set up more of them.</p>
		<p>You can't set up payments until your client has signed the contract.</p>
		<AskLine line="ask-needs" />
	</EntrySection>

	<EntrySection heading="What it costs">
		<p>
			A Credit is {price}, and one Credit covers one birth. Your first three births are free. There's no monthly
			fee, and sales tax is added where it applies.
		</p>
		<p>If you leave, you can download everything and delete your practice yourself.</p>
		<p><a href="/pay-per-birth">How paying by the birth works</a></p>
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
