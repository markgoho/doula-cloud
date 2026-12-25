<!--
/compare/spreadsheets: written to a doula who runs a business on a
spreadsheet, free apps and a group text (ADR-0088). Copy, and the reason for
each part: docs/copy/compare-spreadsheets.md.

The price is printed from the Terms in force (#1841), never typed.
-->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import page from './search.js';

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			You set it up, so you know the due dates are on the second tab, the signed contract is in your email and
			the plan for Saturday is somewhere in a group text.
		</p>
		<p class="lead">
			Your backup doesn't know that. {PRODUCT_NAME} keeps one record for each birth, and a backup you add to
			your practice can open it.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="When to keep the spreadsheet">
		<p>
			If you take on a few births a year, work alone and can find what you need, keep it. It's free, and you
			already know how it works.
		</p>
		<p>You can also set it up any way you like. In {PRODUCT_NAME}, you can add your own questions to a client's record, but you can't rearrange the screens.</p>
	</EntrySection>

	<EntrySection heading="Where it comes apart">
		<ul class="prose-list">
			<li>
				<strong>Your client calls while you're at another birth.</strong> You're typing the hospital, the birth
				plan and the last visit into a text for your backup.
			</li>
			<li>
				<strong>You trade a weekend.</strong> The group text says one thing and the calendar says another.
			</li>
			<li>
				<strong>A payment is due.</strong> The spreadsheet has the date, and you still have to send the invoice
				and check whether it was paid.
			</li>
			<li>
				<strong>Your client asks what was in the contract.</strong> You go looking for it, because your client
				can't see your files.
			</li>
		</ul>
	</EntrySection>

	<EntrySection heading="The same things in {PRODUCT_NAME}">
		<ul class="prose-list">
			<li>
				<strong>Your backup has one screen to read:</strong> your client's phone number, new messages, your notes
				from the last visit, and the birth plan. <a href="/doula-on-call-schedule">On call and backups</a>
			</li>
			<li>
				<strong>For each birth, you see who's on call</strong> and which days nobody is.
			</li>
			<li>
				<strong>You set every payment when the contract is signed,</strong> and your client pays the invoice
				online. <a href="/doula-payment-schedule">Getting paid</a>
			</li>
			<li>
				<strong>Your client signs in</strong> and sees the contract, birth plan, visits, messages and invoices.
			</li>
		</ul>
	</EntrySection>

	<EntrySection heading="Move one birth, not all of them">
		<p>
			You can't import a spreadsheet. Start with your next client, and let the births you have now finish where
			they are.
		</p>
		<p>
			The first birth takes the longest, because you write your contract then. For the next client, you use the same wording.
		</p>
		<p>
			If you go back to the spreadsheet, you can download your records. They come as spreadsheets, with your
			signed contracts as PDFs.
		</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>
			{PRODUCT_NAME} doesn't send texts, remind a client about a late invoice, or sync with your calendar. A
			client can't book a visit or fill in an intake form, and there's no app in an app store. It runs in the
			browser, on your phone or your computer.
		</p>
	</EntrySection>

	<EntrySection heading="What it costs">
		<p>
			A Credit is {price}, and one Credit covers one birth. Your first three births are free. There's no monthly fee, and adding another doula to your practice doesn't change what you pay. Sales tax is added where it applies.
		</p>
		<p>
			Six births in your first year is {creditPriceForCopy(terms, 3)}, because three of them are free.
			<a href="/pay-per-birth">How paying by the birth works</a>
		</p>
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
