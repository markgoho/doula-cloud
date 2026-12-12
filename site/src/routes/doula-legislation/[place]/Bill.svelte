<!--
One bill on a place's page (#3242): the legislature's own number and
title, where it stands, its last action in the legislature's words, and
the link to the legislature's page. A note, when there is one, is ours.
-->
<script lang="ts">
	import { STAGE_LABELS, type ListedBill } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';

	let { bill }: { bill: ListedBill } = $props();

	const stageDate = $derived(bill.stageDate === null ? undefined : formatUpdated(bill.stageDate));
	const actionDate = $derived(bill.lastAction === null ? undefined : formatUpdated(bill.lastAction.date));
	const where = $derived(bill.officialUrl === null ? 'on LegiScan' : "on the legislature's site");
</script>

<article id={`bill-${bill.id}`}>
	<stack-l>
		<h3>{bill.number}: {bill.title}</h3>
		{#if bill.note}
			<p>{bill.note}</p>
		{/if}
		<dl>
			<div>
				<dt>Stage</dt>
				<dd>
					{STAGE_LABELS[bill.stage]}{#if stageDate}, <time datetime={stageDate.datetime}>{stageDate.text}</time>{/if}
				</dd>
			</div>
			{#if bill.lastAction && actionDate}
				<div>
					<dt>Last action</dt>
					<dd>
						<q>{bill.lastAction.action}</q>, <time datetime={actionDate.datetime}>{actionDate.text}</time>
					</dd>
				</div>
			{/if}
			{#if bill.sponsors.length > 0}
				<div>
					<dt>{bill.sponsors.length === 1 ? 'Sponsor' : 'Sponsors'}</dt>
					<dd>{bill.sponsors.join(', ')}</dd>
				</div>
			{/if}
		</dl>
		<p><a href={bill.href}>Read {bill.number} {where}</a></p>
	</stack-l>
</article>

<style>
	h3 {
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		overflow-wrap: anywhere;
	}

	dl > div {
		display: flex;
		flex-wrap: wrap;
		column-gap: var(--space-2);
	}

	dt {
		font-weight: var(--text-subheading-weight);
	}

	dt::after {
		content: ':';
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
