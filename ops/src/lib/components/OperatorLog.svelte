<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { sentAt } from '../feedback.ts';
	import { PagedList } from '../pagedList.svelte.ts';
	import { ACTION_LABELS, logDetail, readOperatorLog, subjectFact, type LogRow } from '../operatorLog.ts';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';

	let { onsignedout, fetcher = fetch }: { onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const log = new PagedList<LogRow>((cursor) => readOperatorLog(cursor, fetcher), () => onsignedout());

	function facts(row: LogRow): { label: string; value: string }[] {
		const out = [
			{ label: 'Operator', value: row.throughConnector ? `${row.operator}, through Claude` : row.operator },
			{ label: 'Time', value: sentAt(row.at) }
		];
		if (row.subject && row.subject.kind !== 'feedback') out.push(subjectFact(row.subject));
		const detail = logDetail(row);
		if (detail) out.push({ label: 'Details', value: detail });
		return out;
	}

	onMount(() => log.load());
</script>

<ErrorSummary errors={log.errors} />

{#if log.state.status === 'loaded'}
	{#if log.state.items.length === 0}
		<p>Nothing has been recorded yet.</p>
	{:else}
		<ul class="rows" role="list">
			{#each log.state.items as row (row.id)}
				<li>
					<stack-l>
						<Heading level={2} variant="card" text={ACTION_LABELS[row.action]} />
						<SummaryList isCompact rows={facts(row)} />
						{#if row.subject?.kind === 'feedback'}
							<Link href={resolve('/feedback/[feedbackId]', { feedbackId: row.subject.id })} label="Open the piece of Feedback" />
						{/if}
					</stack-l>
				</li>
			{/each}
		</ul>
		{#if log.state.nextCursor}
			<Button label="Show more" loading={log.isLoadingMore} onClick={() => log.more()} />
		{/if}
	{/if}
{/if}
