<script lang="ts">
	/*
	 * What stands behind an amount (#3703): each rule, the page or the written
	 * answer it came from, and the day it was last read. Consumers: a Claim's
	 * line and Claim charges.
	 */
	import type { PayerratesShownRule } from '#lib/bff.generated.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatCalendarDay } from '#lib/dates.js';

	interface Properties {
		summary: string;
		rules: readonly PayerratesShownRule[];
	}

	let { summary, rules }: Properties = $props();

	const rows = $derived(rules.map((rule) => ({ label: rule.label, value: rule.says, rule })));
</script>

<Details {summary}>
	<SummaryList {rows} isStacked>
		{#snippet value({ rule })}
			<div class="rule">
				<span>{rule.says}</span>
				{#if rule.backing === 'reading'}
					<div><Badge label="DoulaCloud's reading" variant="neutral" /></div>
				{/if}
				{#each rule.answers as answer (answer.from + answer.answeredOn)}
					<div>
						<Text step="body-sm" text="“{answer.text}”" />
						<Text step="meta" tone="muted" text="Written answer: {answer.from}, {formatCalendarDay(answer.answeredOn)}" />
					</div>
				{/each}
				{#each rule.sources as source (source.url)}
					<div>
						<Link href={source.url} label={source.title} />
						<Text step="meta" tone="muted" text="Last checked: {formatCalendarDay(source.checkedOn)}" />
					</div>
				{/each}
			</div>
		{/snippet}
	</SummaryList>
</Details>

<style>
	@layer components {
		.rule {
			display: grid;
			gap: var(--space-2);
			min-inline-size: 0;
		}
	}
</style>
