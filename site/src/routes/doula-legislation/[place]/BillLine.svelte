<!--
One bill on a place's page (#3256): its number and title as a link to its
own page, then where it stands and since when. A group that mixes
sessions says which session each bill is from.
-->
<script lang="ts">
	import { plainTitle, STAGE_LABELS, type ListedBill } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';

	let { bill, showSession = false }: { bill: ListedBill; showSession?: boolean } = $props();

	const stageDate = $derived(bill.stageDate === null ? undefined : formatUpdated(bill.stageDate));
	const years = $derived(
		bill.session.yearStart === bill.session.yearEnd
			? String(bill.session.yearStart)
			: `${bill.session.yearStart}-${bill.session.yearEnd}`
	);
</script>

<li class="bill">
	<a class="bill-link" href={bill.path}>{bill.number}: {plainTitle(bill.title)}</a>
	<span class="bill-stage"
		>{STAGE_LABELS[bill.stage]}{#if stageDate}, <time datetime={stageDate.datetime}>{stageDate.text}</time>{/if}{showSession ? ` (${years} session)` : ''}</span
	>
</li>

<style>
	.bill {
		overflow-wrap: anywhere;
	}

	.bill-stage {
		display: block;
	}
</style>
