<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isStaff?: boolean;
		isEmpty?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Visit list, as Staff read it', props: { isStaff: true } },
		{ name: 'Visit list, empty', props: { isEmpty: true } }
	];
</script>

<script lang="ts">
	import VisitList from '#lib/components/organisms/VisitList.svelte';
	import { portalItems, staffItems } from '#lib/visitList.js';

	let { isStaff = false, isEmpty = false }: Properties = $props();

	const long = `https://example.org/${'car-seat-'.repeat(19)}`;
	const client = portalItems({
		items: [
			{ itemId: '1', text: long, isYours: true, isDone: false },
			{ itemId: '2', text: 'Night feeds', isYours: false, addedBy: 'Marguerite Ashworth-Delacroix-Whitfield', isDone: true }
		],
		canAdd: true,
		hasEnded: false
	});
	const staff = staffItems(
		[
			{ itemId: '1', text: long, addedBy: 'Anne-Marie Ochieng-Whitfield', addedByStaffId: 'staff-1', addedAt: '2026-12-17T15:00:00Z' },
			{ itemId: '2', text: 'Night feeds', addedBy: 'Priya Raman', addedAt: '2026-12-17T15:00:00Z', doneBy: 'Priya Raman', doneAt: '2026-12-18T15:00:00Z' }
		],
		'America/New_York',
		'staff-1'
	);
	const nothing = () => Promise.resolve();
	const shown = $derived(isStaff ? staff : client);
</script>

<stack-l space="var(--space-6)">
	<h1>Visit list</h1>

	<section>
		<h2>The list kept for the next visit</h2>
		<p>Each item says who added it. One form is open at a time, in the place of what opened it.</p>
		<VisitList
			items={isEmpty ? [] : shown}
			level={3}
			note="Questions and topics for this visit"
			canAdd
			onAdd={nothing}
			onChange={nothing}
			onRemove={nothing}
			onMarkDone={nothing}
			onMovedOn={nothing}
		/>
	</section>
</stack-l>
