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
			It's easier to talk about money once, on the day you both sign. That day, you set every payment in {PRODUCT_NAME}, and when each one is due. Your client gets one email with all of them.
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
			Say your fee is $1,200. You could set $400 due this week and $800 due at 36 weeks. {PRODUCT_NAME} works
			out that day from the baby's due date.
		</p>
		<p>
			You can also split it into 2 or 3 equal payments, and pick the day each one is due. Each payment is its own
			invoice.
		</p>
	</EntrySection>

	<EntrySection heading="What your client gets">
		<p>
			The first email has a link to the new invoices. Your client signs in to see each amount and the day it's
			due, and pays there by card or from a bank account.
		</p>
		<p>
			The email doesn't give the amount or your name, in case someone else reads it. Tell your client to expect
			an email from {PRODUCT_NAME}.
		</p>
	</EntrySection>

	<EntrySection heading="You don't have to write the reminder">
		<p>
			{PRODUCT_NAME} can email your client 3 days before each payment is due, and 3 days after if it isn't paid. You turn reminders on as you send the invoices, and you can change them later.
		</p>
		<p>
			You can also press a button to send one today. Your client gets at most one email a day about paying.
		</p>
		<p>
			Like the first email, a reminder leaves out the amount and your name.
		</p>
		<p>
			Once you record a birth or a loss, the reminders still to come are turned off. You can still send one yourself.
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
		<p>When you sign in, the first screen lists late invoices and how many days late each one is.</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>
			{PRODUCT_NAME} doesn't charge a saved card on the day a payment is due. Your client opens the invoice and pays it.
		</p>
		<p>Your client can't pay part of an invoice. For smaller payments, set up more of them.</p>
		<p>{PRODUCT_NAME} doesn't send texts.</p>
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
