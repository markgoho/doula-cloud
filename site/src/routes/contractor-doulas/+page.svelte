<!--
/contractor-doulas (#3090): written to an owner who offers births to
contractor doulas (ADR-0088). Copy, each fact and where it was read:
docs/copy/contractor-doulas-page.md.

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

	const version = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(version);
	const fiveBirths = creditPriceForCopy(version, 5);
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			It's Saturday night, two clients are in labor, and you're reading back through a group text to see who said
			yes to what.
		</p>
		<p class="lead">
			In {PRODUCT_NAME}, one screen shows each birth and who's on call for it tonight. If a birth has nobody, it
			says so.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula agency, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading="When a birth has nobody on call">
		<p>
			An owner or an admin presses Add a Doula. For each employee, you see whether that doula is free that day or
			on call for other births. Contractors are on the list too, but {PRODUCT_NAME} doesn't know when a contractor
			is free, so ask.
		</p>
		<p>An employee goes on call right away. A contractor gets an offer first, and can say no.</p>
		<p>{PRODUCT_NAME} shows who's on call. It can't tell you who's already at a birth, so you'd still call.</p>
	</EntrySection>

	<EntrySection heading="Every client your agency has">
		<p>
			The client list shows who each client's doula is, what the client owes, and what needs you first: nobody on
			call, no doula yet, or an unsigned contract.
		</p>
	</EntrySection>

	<EntrySection heading="Put the fee in writing before the yes">
		<p>
			Maybe you agreed on the fee in a text, and now it's three months later and you're scrolling for the number.
		</p>
		<p>
			In {PRODUCT_NAME}, you send an offer. The contractor sees the due date, the general area, the fee, and any
			terms you write, like how many prenatal visits you expect. It gives your client's first initial, and no
			name.
		</p>
		<p>The contractor gets an email about it and has seven days to answer. After that the offer closes, and you can send another.</p>
		<p>You can offer the same birth to more than one doula. Whoever says yes first takes it.</p>
		<p>Or let your client pick. Each doula who says yes is available, but not booked. You choose which of them to show your client, and you book the one your client picks.</p>
		<p>
			If you haven't settled on a fee, the <a href="/tools/contractor-doula-pay">contractor doula pay
			calculator</a> shows what you'd pay and what your agency keeps.
		</p>
	</EntrySection>

	<EntrySection heading="When two doulas share a birth">
		<p>
			Two doulas can be on the same birth, each with a fee. Send one offer, wait for the yes, and then send the other. If you send both at once, the first yes closes the other one.
		</p>
		<p>
			Then you set the days each doula is on call. One could have the days through March 10, and the other from March 11. Or the two doulas can take turns, every other night or every other week.
		</p>
		<p>
			{PRODUCT_NAME} charges you the same for that birth as for a birth with one doula.
		</p>
	</EntrySection>

	<EntrySection heading="What a contractor can see">
		<p>
			After saying yes, a contractor can open that one birth and work in it. Your other births stay closed.
		</p>
		<p>
			A contractor sees the agreed fee, not what the client pays you. Invoices on that birth show the dates and
			whether they're paid, without amounts.
		</p>
		<p>
			When you mark the care complete, the birth closes to the contractor. The fee, the terms and what you paid
			stay on the contractor's list of offers.
		</p>
		<p>
			An employee doula can see every client your agency has. You choose employee or contractor when you invite
			each person, and you can change it later.
		</p>
	</EntrySection>

	<EntrySection heading="Paying a contractor">
		<p>
			{PRODUCT_NAME} doesn't pay the doulas you work with. You pay them the way you do now, then mark the fee
			paid, with the day and how you paid.
		</p>
		<p>The contractor sees that too, next to the fee. Until you record it, it says "Not recorded yet".</p>
	</EntrySection>

	<EntrySection heading="What each doula has to do">
		<p>
			Each doula opens an email and sets up a sign-in. {PRODUCT_NAME} runs in the browser on a phone, so there's
			no app to install.
		</p>
	</EntrySection>

	<EntrySection heading="What it costs">
		<p>
			A Credit is {price}, and one Credit covers one birth. Postpartum care you sell on its own is one Credit too. Your first three are free, births or postpartum, and after that five births is {fiveBirths}.
		</p>
		<p>
			You buy Credits when you need them, and there's no monthly fee. The price is the same with two doulas or fourteen. Sales tax is added where it applies.
		</p>
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it.
		</p>
		<p>If you leave, you can download everything and delete your agency from {PRODUCT_NAME} yourself. </p>
	</EntrySection>

	<EntrySection heading="If you have births under way now">
		<p>
			You can't import clients from a spreadsheet or another tool. The simplest start is to add each new birth and
			let the ones under way finish where they are.
		</p>
		<p>
			Until they're all in, the On call screen shows only the births you've added. If you'd rather move everyone,
			you'd add each client yourself, and each birth uses a Credit.
		</p>
	</EntrySection>

	<EntrySection heading="What it doesn't do">
		<p>
			{PRODUCT_NAME} doesn't prepare tax forms for contractors, and I can't tell you whether a doula is a
			contractor or an employee.
		</p>
		<p>
			It doesn't send texts or sync with your calendar. On call is for births, so postpartum care doesn't show
			there.
		</p>
		<AskLine line="ask-needs" />
	</EntrySection>

	<EntrySection heading="Who built DoulaCloud">
		<p>
			I'm Mark. I built {PRODUCT_NAME} in Rochester, New York. If you run an agency and something here doesn't fit
			how you work, email me at <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>.
		</p>
	</EntrySection>

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when it opens. Joining the waitlist doesn't sign your agency up for
				anything, and you can set up later without a credit card.
			</p>
		</WaitlistPanel>
	</div>
</SearchPageFrame>
