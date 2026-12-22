<script lang="ts">
	/*
	 * Whose work a list shows (#3680, #3763): "Any Doula", "You", then each
	 * Doula for an Owner or an Admin. It draws nothing where there is no
	 * choice, and is held in place, disabled, until the roster lands.
	 */
	import Select from '../atoms/Select.svelte';
	import { doulaNarrowingTo, type DoulaNarrowing } from '../../doulaNarrowing.js';
	import { doulaFilterOptions, isDoulaFilterOffered, isOwnerOrAdmin, type LabeledValue, type RoleSession } from '../../roles.js';

	interface Properties {
		session: RoleSession & { staffId?: string; hasOtherDoulas?: boolean; hasMultipleDoulas?: boolean };
		doulas: readonly LabeledValue[];
		isRosterLanded: boolean;
		narrowing: DoulaNarrowing;
		/**
		 * What the group holds, for a screen reader: "Which Invoices".
		 */
		label: string;
		onChoose: (narrowing: DoulaNarrowing) => void;
	}

	let { session, doulas, isRosterLanded, narrowing, label, onChoose }: Properties = $props();

	const isPickerOffered = $derived(isOwnerOrAdmin(session));
	const isDrawn = $derived(isDoulaFilterOffered(session, isPickerOffered, narrowing.doula !== ''));
	const options = $derived(
		!isRosterLanded && narrowing.doula !== ''
			? [{ value: narrowing.doula, label: '' }]
			: doulaFilterOptions(session, doulas, isPickerOffered)
	);
	const value = $derived(narrowing.isMine ? (session.staffId ?? '') : narrowing.doula);
</script>

{#if isDrawn}
	<div role="group" aria-label={label}>
		<Select
			pill
			ariaLabel="Doula"
			name="doula"
			{options}
			{value}
			disabled={isPickerOffered && !isRosterLanded}
			onChange={(chosen) => onChoose(doulaNarrowingTo(chosen, session))}
		/>
	</div>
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
