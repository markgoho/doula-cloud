<script lang="ts">
	/*
	 * Whose work a list shows (#3680, #3763, #4120): "You", then each Doula for
	 * an Owner or an Admin, as boxes up to five and a dropdown past that
	 * (`ChoiceFilter`). It draws nothing where there is no choice, and is held
	 * in place, disabled, until the roster lands.
	 */
	import ChoiceFilter from './ChoiceFilter.svelte';
	import { severalOf } from '../../severalOf.js';
	import { doulaNarrowingTo, type DoulaNarrowing } from '../../doulaNarrowing.js';
	import { ANY_DOULA, canNarrowToMine, doulaFilterOptions, isDoulaFilterOffered, isOwnerOrAdmin, type LabeledValue, type RoleSession } from '../../roles.js';

	interface Properties {
		session: RoleSession & { staffId: string; hasOtherDoulas?: boolean; hasMultipleDoulas?: boolean };
		doulas: readonly LabeledValue[];
		isRosterLanded: boolean;
		narrowing: DoulaNarrowing;
		/**
		 * What the group holds, for a screen reader: "Which Invoices". Left out
		 * where the filter is part of a row of them.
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
		/**
		 * The list's address under a narrowing.
		 */
		hrefOf: (narrowing: DoulaNarrowing) => string;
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
		hrefOf,
		onChoose
	}: Properties = $props();

	const isPickerOffered = $derived(isOwnerOrAdmin(session));
	const isDrawn = $derived(isDoulaFilterOffered(session, isPickerOffered, narrowing.doula !== '', { canPickMatch, isYouOffered }));
	const offered = $derived(doulaFilterOptions(session, doulas, isPickerOffered, isYouOffered));
	const isAwaited = $derived(isPickerOffered && !isRosterLanded);
	const own = $derived(session.staffId);
	const chosen = $derived([...new Set([...(narrowing.isMine ? [own] : []), ...severalOf(narrowing.doula)])]);
	// One the roster does not name is still a choice, so it can be switched off.
	const unnamed = $derived(
		chosen.filter((id) => offered.every((option) => option.value !== id)).map((value) => ({ value, label: isAwaited ? '' : 'Another Doula' }))
	);
	const choices = $derived([...offered.slice(1), ...unnamed]);
	const narrowingOf = (ids: string[]) => doulaNarrowingTo(ids.join(','), session);
</script>

{#snippet filter()}
	<ChoiceFilter
		name="doula"
		label="Doula"
		{choices}
		{chosen}
		everyLabel={ANY_DOULA}
		severalLabel={(count) => `${count} Doulas`}
		{isAwaited}
		hrefOf={(ids) => hrefOf(narrowingOf(ids))}
		onChoose={(ids) => onChoose(narrowingOf(ids))}
	/>
{/snippet}

{#if isDrawn && label}
	<div role="group" aria-label={label}>{@render filter()}</div>
{:else if isDrawn}
	{@render filter()}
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
