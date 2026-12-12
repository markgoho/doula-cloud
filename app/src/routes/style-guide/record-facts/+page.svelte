<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isAlone?: boolean;
		isPacked?: boolean;
	}

	/*
	 * A record's smallest strip: one fact, as a Completed record nobody is
	 * on has when the care phase is all there is to say (#3040). Packed, the
	 * strip a record's header draws, its cells sitting together (#3213).
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Record facts, one fact', props: { isAlone: true } },
		{ name: 'Record facts, packed as a record header', props: { isPacked: true } }
	];
</script>

<script lang="ts">
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let { isAlone = false, isPacked = false }: Properties = $props();

	/*
	 * The longest realistic values beside short ones (ADR-0025): four
	 * Doulas with double-barreled names, a due day with its weeks, and a
	 * richer cell, which takes the room the plain ones leave.
	 */
	const facts: RecordFact[] = [
		{ label: 'Care phase', value: 'Active' },
		{ label: 'Due', value: 'Mar 1, 2027', datetime: '2027-03-01', more: '37 weeks' },
		{ label: 'Pregnancy', rich: pregnancy, isWide: true },
		{
			label: 'Doulas',
			value: 'Persephone Vandermeulen-Achterberg, Anne-Marie Ochieng-Whitfield, Bo Ng, Priya Raman',
			isGrowing: true
		}
	];
</script>

{#snippet pregnancy()}
	<span>37 weeks, due Mar 1, 2027</span>
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Record facts</h1>

	<section>
		<h2>A record's facts as a ruled strip</h2>
		<RecordFacts facts={isAlone ? facts.slice(0, 1) : facts} {isPacked} />
	</section>
</stack-l>
