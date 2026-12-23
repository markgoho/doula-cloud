<!--
The contractor-doulas job page (#3090, ADR-0069). Copy word for word from
docs/copy/contractor-doulas-page.md, which carries each fact and where it
was read on trunk.

The waitlist card is the home page's own, unchanged: DoulaCloud opens in
January 2027, so the page asks for nothing else.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import page from './search.js';
</script>

<SearchPageFrame {page}>
	<p>
		If some of your doulas are contractors, DoulaCloud lets you keep each contractor to the births
		you offered. You offer a birth and the contractor says yes or no. DoulaCloud then records the fee you agreed.
	</p>
	<p>DoulaCloud doesn't pay your doulas, so you pay them yourself.</p>
	<p>DoulaCloud opens in January 2027, so you can't try this yet.</p>

	<PageSection heading="Contractor or employee">
		<p>
			You choose whether someone you invite is an employee or a contractor. An owner or an admin
			can change it later.
		</p>
		<p>
			An employee doula can see every client in your practice. A contractor can see only the work you
			offered and the contractor accepted. A contractor who is also an owner or an admin can see the
			whole practice, because those roles do.
		</p>
		<p>
			I can't tell you whether a doula is a contractor. DoulaCloud doesn't check.
		</p>
	</PageSection>

	<PageSection heading="Offering a birth">
		<p>
			You send an offer from the birth. Pick a doula who's already in your practice, or type an email
			address and DoulaCloud emails an invitation along with the offer. A doula who joins that way
			joins as a contractor.
		</p>
		<p>
			An offer says the client's first initial, the general area, the due date, the fee, and any terms you write. An offer doesn't say the client's name, so a doula who says no never learns who
			the client was.
		</p>
		<p>
			The contractor has seven days to accept or decline. Accepting puts that contractor on the birth.
			If the contractor declines, that offer is over, and you can send another one.
		</p>
		<p>
			You can offer the same birth to more than one doula at once. Whoever says yes first takes it, and the other
			offers show as taken by someone else.
		</p>
	</PageSection>

	<PageSection heading="What a contractor can see">
		<p>
			Before saying yes, the contractor sees only the offer. After saying yes, the contractor can open
			that one birth and work in it.
		</p>
		<p>
			A contractor can't open your other births or see the balance of credits you've bought. A contractor can't see what you charge the client either. The contractor sees the agreed fee. On that birth's invoices, the contractor sees the dates and the status (open, overdue, paid or void), but not the amounts.
		</p>
		<p>
			When the work ends, the birth page says so. The fee, the terms and what you paid stay on the
			contractor's list of offers.
		</p>
	</PageSection>

	<PageSection heading="The agreed fee">
		<p>
			An offer to a contractor carries a fee, one dollar amount for the whole job. The contractor sees it on the
			offer, and again on the birth after accepting, with the terms you wrote.
		</p>
		<p>
			DoulaCloud keeps the amount and doesn't work it out. If you're deciding what to offer, the <a
				href="/tools/contractor-doula-pay">contractor doula pay calculator</a
			> shows what you'd pay and what your agency keeps.
		</p>
	</PageSection>

	<PageSection heading="Paying a contractor">
		<p>
			DoulaCloud sends no money to a doula. You pay each contractor the way you do
			now, by check, bank transfer, cash or something else.
		</p>
		<p>
			Once you've paid, you can record it. On the birth, choose to mark the fee paid, then say how you
			paid and on what day. You can add a note. The contractor sees what was paid, how and
			when, next to the fee. Until you record it, the contractor sees "Not recorded yet".
		</p>
		<p>
			If you record one by mistake, you remove it and give a reason. DoulaCloud keeps both.
		</p>
		<p>DoulaCloud doesn't prepare tax forms for contractors.</p>
	</PageSection>

	<PageSection heading="Get an email when DoulaCloud opens">
		<p>Put your name down and I'll write when it's open.</p>
		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</PageSection>
</SearchPageFrame>
