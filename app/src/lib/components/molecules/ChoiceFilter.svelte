<script lang="ts">
	/*
	 * One group of choices that narrows a list (ADR-0089, #4789): a box for
	 * each choice up to five, any number of them on and none on for
	 * everything, and one dropdown past five. It draws no wrapper, so its
	 * controls sit in the row around them.
	 */
	import Link from '../atoms/Link.svelte';
	import Select from '../atoms/Select.svelte';
	import { MOST_CHOICES_SHOWN, severalOf, toggled } from '../../severalOf.js';
	import type { Properties } from './ChoiceFilter.types.js';

	let { name, label, choices, chosen, everyLabel, severalLabel, isAwaited = false, hrefOf, onChoose }: Properties = $props();

	const isDropdown = $derived(isAwaited || choices.length > MOST_CHOICES_SHOWN);
	const joined = $derived(chosen.join(','));
	const options = $derived([
		{ value: '', label: everyLabel },
		...choices,
		...(chosen.length > 1 ? [{ value: joined, label: severalLabel(chosen.length) }] : [])
	]);

	function press(event: MouseEvent, value: string) {
		if (event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		onChoose(toggled(chosen, value));
	}
</script>

{#if isDropdown}
	<Select
		pill
		ariaLabel={label}
		{name}
		{options}
		value={joined}
		disabled={isAwaited}
		onChange={(value) => onChoose(severalOf(value))}
	/>
{:else}
	{#each choices as choice (choice.value)}
		<Link
			href={hrefOf(toggled(chosen, choice.value))}
			label={choice.label}
			variant="box"
			pressed={chosen.includes(choice.value)}
			onClick={(event) => press(event, choice.value)}
		/>
	{/each}
{/if}
