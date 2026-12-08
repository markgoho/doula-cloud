<script lang="ts">
	// PROTOTYPE (#3026), header variant C: the facts as a line a person would say aloud.
	import { formatCalendarDay } from '#lib/dates.js';

	interface Properties {
		carePhase: string;
		dueDay?: string;
		weeks?: number;
		doulas: string[];
		isCompleted: boolean;
	}

	let { carePhase, dueDay, weeks, doulas, isCompleted }: Properties = $props();

	const names = $derived(new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(doulas));
</script>

<p>
	{#if weeks !== undefined}<b>{weeks} weeks</b>{' along, '}{/if}{#if dueDay}{'due '}<b><time datetime={dueDay}>{formatCalendarDay(dueDay)}</time></b>{'. '}{/if}<b>{carePhase}</b
	>{#if doulas.length > 0}{', with '}<b>{names}</b>.{:else if isCompleted}.{:else}{'. '}<b>No Doula yet</b>.{/if}
</p>

<style>
	p {
		margin: 0;
		max-inline-size: var(--measure);
		color: var(--color-on-surface-muted);
		font-size: var(--text-body-size);
		line-height: var(--text-body-leading);
		text-wrap: pretty;
	}

	b {
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
	}
</style>
