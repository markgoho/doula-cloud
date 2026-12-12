<!--
/doula-legislation/<place>/<bill> (#3256): one bill: where it stands, its
last action, its sponsors, its history, and the link to the legislature's
page. A note, when there is one, is ours. A bill that only mentions doulas
in its text is noindexed. Copy: docs/copy/doula-legislation.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { STAGE_LABELS } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import Closing from '../../Closing.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const bill = $derived(data.bill);
	const stageDate = $derived(bill.stageDate === null ? undefined : formatUpdated(bill.stageDate));
	const actionDate = $derived(bill.lastAction === null ? undefined : formatUpdated(bill.lastAction.date));
	const where = $derived(bill.officialUrl === null ? 'on LegiScan' : "on the legislature's site");
	const steps = $derived(bill.history.map((step) => ({ ...step, when: formatUpdated(step.date) })));
</script>

<SearchPageFrame page={data.page} isIndexed={bill.isAboutDoulas}>
	<stack-l>
		{#if bill.note}
			<p class="note">{bill.note}</p>
		{/if}
		{#if !bill.isAboutDoulas}
			<p>This bill mentions doulas only in its text, not in its title or summary.</p>
		{/if}
		<dl class="facts">
			<div>
				<dt>Stage</dt>
				<dd>
					{STAGE_LABELS[bill.stage]}{#if stageDate}, <time datetime={stageDate.datetime}>{stageDate.text}</time>{/if}
				</dd>
			</div>
			<div>
				<dt>Session</dt>
				<dd>{bill.session.title}{bill.session.adjourned ? ', adjourned' : ''}</dd>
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
		<p><a href={data.place.path}>All the bills in {data.place.name}</a></p>
	</stack-l>

	{#if steps.length > 0}
		<PageSection id="history" heading="History">
			<ol class="history">
				{#each steps as step, index (index)}
					<li><time datetime={step.when.datetime}>{step.when.text}</time>: <q>{step.action}</q></li>
				{/each}
			</ol>
			{#if bill.historyCount > steps.length}
				<p>These are the latest {steps.length} of {bill.historyCount} actions. The legislature's page has the rest.</p>
			{/if}
		</PageSection>
	{/if}

	<Closing source={data.source} />
</SearchPageFrame>

<style>
	.facts > div {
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

	.history {
		display: grid;
		gap: var(--space-related);
		padding: 0;
		list-style: none;
		overflow-wrap: anywhere;
	}
</style>
