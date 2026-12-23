<script lang="ts">
	/*
	 * Whose work a list shows (#3680, #3763, #4120): "Any Doula", "You", then
	 * each Doula for an Owner or an Admin. It draws nothing where there is no
	 * choice, and is held in place, disabled, until the roster lands.
	 */
	import Select from '../atoms/Select.svelte';
	import { doulaNarrowingTo, type DoulaNarrowing } from '../../doulaNarrowing.js';
	import { canNarrowToMine, doulaFilterOptions, isDoulaFilterOffered, isOwnerOrAdmin, type LabeledValue, type RoleSession } from '../../roles.js';

	interface Properties {
		session: RoleSession & { staffId: string; hasOtherDoulas?: boolean; hasMultipleDoulas?: boolean };
		doulas: readonly LabeledValue[];
		isRosterLanded: boolean;
		narrowing: DoulaNarrowing;
		/**
		 * What the group holds, for a screen reader: "Which Invoices". Left out
		 * where the select is one control in a row of them.
		 */
		label?: string;
		/**
		 * Whether picking a Doula can match anything in the list as it stands.
		 * One already in the address is drawn either way, so it can be cleared.
		 */
		canPickMatch?: boolean;
		/**
		 * Whether "You" can match anything, where a list knows more than the
		 * session says.
		 */
		isYouOffered?: boolean;
		onChoose: (narrowing: DoulaNarrowing) => void;
	}

	let {
		session,
		doulas,
		isRosterLanded,
		narrowing,
		label,
		canPickMatch = true,
		isYouOffered = canNarrowToMine(session),
		onChoose
	}: Properties = $props();

	const isPickerOffered = $derived(isOwnerOrAdmin(session));
	const isDrawn = $derived(isDoulaFilterOffered(session, isPickerOffered, narrowing.doula !== '', { canPickMatch, isYouOffered }));
	const offered = $derived(doulaFilterOptions(session, doulas, isPickerOffered, isYouOffered));
	const isNameAwaited = $derived(!isRosterLanded && offered.every((option) => option.value !== narrowing.doula));
	const options = $derived(isNameAwaited ? [...offered, { value: narrowing.doula, label: '' }] : offered);
	const value = $derived(narrowing.isMine ? session.staffId : narrowing.doula);
</script>

{#snippet select()}
	<Select
		pill
		ariaLabel="Doula"
		name="doula"
		{options}
		{value}
		disabled={isPickerOffered && !isRosterLanded}
		onChange={(chosen) => onChoose(doulaNarrowingTo(chosen, session))}
	/>
{/snippet}

{#if isDrawn && label}
	<div role="group" aria-label={label}>{@render select()}</div>
{:else if isDrawn}
	{@render select()}
{/if}

<style>
	@layer components {
		div {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2);
		}
	}
</style>
