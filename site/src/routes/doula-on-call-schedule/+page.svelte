<!--
/doula-on-call-schedule (#3089): written to a solo birth doula with a
backup (ADR-0088). Copy, each fact and where it was read:
docs/copy/doula-on-call-schedule.md.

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
			Your backup said yes in a text two months ago. Now your backup needs a phone number and a birth plan, and
			you're in a delivery room.
		</p>
		<p class="lead">
			In {PRODUCT_NAME}, you put your backup on the birth ahead of time. When you call, your backup opens that
			birth on a phone and reads it.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="Put your backup on the birth early">
		<p>
			Say you have a wedding in three weeks. You add the hours you're away, and {PRODUCT_NAME} shows that nobody
			is on call.
		</p>
		<p>
			Press Find a backup, type the other doula's email address, choose which births, and say what you'll pay
			for each one. The other doula has seven days to say yes or no. If you don't hear back, the offer closes
			and you can ask someone else.
		</p>
		<p>Your backup makes a free sign-in and doesn't pay {PRODUCT_NAME} anything. You don't pay more either.</p>
	</EntrySection>

	<EntrySection heading="What your backup reads">
		<p>
			One screen has what a doula walking in needs: your client's phone number, new messages, your notes from
			the last visit, and the birth plan.
		</p>
		<p>
			Your backup sees only the births you've agreed on. Before saying yes, that's a first initial, the area,
			the due date and the fee.
		</p>
	</EntrySection>

	<EntrySection heading="Days nobody is on call">
		<p>
			The On call screen lists your births, with a bar for the days each one is on call. A gap in the bar is a
			day with nobody.
		</p>
		<p>You choose when on call starts, such as at 37 weeks, and how many days past the due date it can run.</p>
	</EntrySection>

	<EntrySection heading="If two of you share births">
		<p>
			If you and another doula are both on a birth, you can set which days each of you is on call. You could be
			on call through March 10, and the other doula from March 11.
		</p>
		<p>
			You can also alternate nights or weeks. You pick who goes first, and {PRODUCT_NAME} fills in the days. If
			you change over at 8am, whoever has Monday night is on call from 8am Monday to 8am Tuesday.
		</p>
		<p>You can each see who's on call tonight and whose days come next.</p>
	</EntrySection>

	<EntrySection heading="What's still up to you">
		<p>
			{PRODUCT_NAME} won't find a backup for you, and it doesn't call or text one. If a client calls you at 2
			a.m. and you can't go, you still phone your backup yourself.
		</p>
		<p>
			If your backup is already on a birth, {PRODUCT_NAME} doesn't send an email about your time away. Tell your
			backup yourself.
		</p>
		<p>This is for births. Postpartum care has no on-call days.</p>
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
