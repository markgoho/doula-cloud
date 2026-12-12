<!--
/doula-legislation/<place>/<bill> (#3256): one bill: where it stands, its
last action, its sponsors, its history, and the link to the legislature's
page. A note, when there is one, is ours; without one, software's summary
of the bill's text, labeled as such (#3304). A bill that only mentions doulas
in its text is noindexed. Copy: docs/copy/doula-legislation.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { STAGE_LABELS, STAGE_STEPS, stageStep } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import Closing from '../../Closing.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const bill = $derived(data.bill);
	const stageDate = $derived(bill.stageDate === null ? undefined : formatUpdated(bill.stageDate));
	const actionDate = $derived(bill.lastAction === null ? undefined : formatUpdated(bill.lastAction.date));
	const where = $derived(bill.officialUrl === null ? 'on LegiScan' : "on the legislature's site");
	const steps = $derived(bill.history.map((step) => ({ ...step, when: formatUpdated(step.date) })));
	const reached = $derived(stageStep(bill.stage));
	const ladder = $derived(
		['Introduced', 'Passed one chamber', 'Passed both chambers', bill.stage === 'adopted' ? 'Adopted' : 'Law']
			.slice(0, STAGE_STEPS)
			.map((label, index) => ({ label, isDone: reached !== undefined && index < reached, isCurrent: index + 1 === reached }))
	);
</script>

<SearchPageFrame page={data.page} isIndexed={bill.isAboutDoulas}>
	{#if bill.note}
		<section class="note">
			<h2>In plain words</h2>
			<p>{bill.note}</p>
		</section>
	{:else if bill.summary}
		<section class="note">
			<h2>In plain words</h2>
			<p>{bill.summary}</p>
			{#if bill.impact}
				<p><strong>Impact:</strong> {bill.impact}</p>
			{/if}
			<p class="written-by">Software wrote this from the bill's text, and I haven't checked it. Read the bill to be sure.</p>
		</section>
	{/if}
	{#if !bill.isAboutDoulas}
		<p>This bill mentions doulas only in its text, not in its title.</p>
	{/if}

	<PageSection id="stage" heading="Where it stands: {STAGE_LABELS[bill.stage]}">
		{#if reached !== undefined}
			<ol class="ladder">
				{#each ladder as rung (rung.label)}
					<li class:done={rung.isDone} aria-current={rung.isCurrent ? 'step' : undefined}>
						<span class="bar" aria-hidden="true"></span>
						<span class="rung">{rung.label}</span>
						{#if rung.isCurrent && stageDate}
							<time datetime={stageDate.datetime}>{stageDate.text}</time>
						{/if}
					</li>
				{/each}
			</ol>
		{:else if stageDate}
			<p>Since <time datetime={stageDate.datetime}>{stageDate.text}</time>.</p>
		{/if}
		<dl class="facts">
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
			<div>
				<dt>Session</dt>
				<dd>{bill.session.title}{bill.session.adjourned ? ', adjourned' : ''}</dd>
			</div>
		</dl>
		<p><a href={bill.href}>Read {bill.number} {where}</a></p>
	</PageSection>

	{#if steps.length > 0}
		<PageSection id="history" heading="History">
			<ol class="history">
				{#each steps as step, index (index)}
					<li><time datetime={step.when.datetime}>{step.when.text}</time> <q>{step.action}</q></li>
				{/each}
			</ol>
			{#if bill.historyCount > steps.length}
				<p>These are the latest {steps.length} of {bill.historyCount} actions. The legislature's page has the rest.</p>
			{/if}
		</PageSection>
	{/if}

	<p><a href={data.place.path}>All the bills in {data.place.name}</a></p>

	<Closing source={data.source} />
</SearchPageFrame>

<style>
	.note {
		display: grid;
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: var(--page-measure, var(--measure));
		margin-inline: auto;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-5);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background: var(--color-surface-bright);
	}

	.note h2 {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		font-weight: var(--text-label-weight);
	}

	.written-by {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.ladder {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14ch), 1fr));
		gap: var(--space-4) var(--space-3);
		padding: 0;
		list-style: none;
	}

	.ladder li {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.ladder .done {
		color: var(--color-on-surface);
	}

	.ladder [aria-current] .rung {
		font-weight: var(--text-label-weight);
	}

	.ladder time {
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}

	.bar {
		block-size: var(--space-1);
		border-radius: var(--radius-pill);
		background: var(--color-outline-variant);
	}

	.done .bar {
		background: var(--color-on-surface-variant);
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 22ch), 1fr));
		gap: var(--space-4) var(--space-5);
	}

	.facts > div {
		display: grid;
		align-content: start;
		gap: var(--space-1);
	}

	dt {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.history {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		padding: 0;
		list-style: none;
		overflow-wrap: anywhere;
	}

	.history li {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		gap: var(--space-1) var(--space-4);
		padding-block: var(--space-2);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.history time {
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}
</style>
