<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import type { OncallWindow } from '#lib/bff.generated.js';
	import { dayCount, daysHeld, daysWithin, stretchWords, type DoulaDraft, type StretchDraft } from '#lib/onCallDays.js';

	let {
		doula,
		window,
		onChange,
		onAdd
	}: {
		doula: DoulaDraft;
		window: OncallWindow;
		onChange: (stretch: StretchDraft) => void;
		onAdd: () => void;
	} = $props();

	const count = $derived(dayCount(daysHeld(window, doula.stretches)));
	const inside = $derived(doula.stretches.filter((stretch) => daysWithin(window, stretch)));
	const outside = $derived(doula.stretches.filter((stretch) => !daysWithin(window, stretch)));
	const countId = $derived(`doula-days-count-${doula.staffId}`);
</script>

{#snippet chips(stretches: readonly StretchDraft[])}
	<ul class="chips">
		{#each stretches as stretch (stretch.id)}
			{@const words = stretchWords(window, stretch)}
			<li id="stretch-{stretch.id}">
				<Button label={words} ariaLabel="{words}, change for {doula.name}" variant="secondary" size="sm" onClick={() => onChange(stretch)} />
			</li>
		{/each}
	</ul>
{/snippet}

<section class="doula" aria-label={doula.name}>
	<div class="who">
		<Heading level={2} variant="card" text={doula.name} />
		<p class="count" id={countId}>
			{count === 1 ? '1 day' : `${count} days`}{doula.stretches.length === 0 ? ', all on-call days' : ''}
		</p>
	</div>
	{#if inside.length > 0}{@render chips(inside)}{/if}
	{#if outside.length > 0}
		<Text text="Outside the on-call days" tone="muted" />
		{@render chips(outside)}
	{/if}
	<div id="add-days-{doula.staffId}">
		<Button
			label={doula.stretches.length === 0 ? 'Choose days' : 'Add days'}
			ariaLabel="{doula.stretches.length === 0 ? 'Choose days' : 'Add days'} for {doula.name}"
			describedBy={countId}
			variant="link"
			onClick={onAdd}
		/>
	</div>
</section>

<style>
	@layer components {
		.doula {
			display: grid;
			gap: var(--space-3);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.who {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.count {
			margin: 0;
			color: var(--color-on-surface-variant);
		}

		.chips {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
