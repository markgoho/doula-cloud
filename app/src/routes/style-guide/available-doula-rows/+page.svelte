<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isTinted?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Available Doula rows, tinted under a gap in cover', props: { isTinted: true } }
	];
</script>

<script lang="ts">
	import type { AvailableDoula } from '#lib/availableDoulas.js';
	import AvailableDoulaRows from '#lib/components/molecules/AvailableDoulaRows.svelte';

	let { isTinted = false }: Properties = $props();

	const doulas: AvailableDoula[] = [
		{ staffId: 'persephone', name: 'Persephone Adeyemi-Wollstonecraft', why: 'On this birth, 2 other births today', isContractor: false },
		{ staffId: 'priya', name: 'Priya Raman', why: 'Free that day', isContractor: false },
		{ staffId: 'lena', name: 'Lena Vasquez', why: 'Free that day', isContractor: true }
	];

	let busyId = $state('');
	const noop = () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>Available Doula rows</h1>

	<section>
		<h2>One row for each Doula who could take the days</h2>
		<p>
			An avatar, a name, the one fact that decides it, and the act. An employee is put on call and a
			contractor is sent an Offer. The first row carries the one primary. Plain in the drawer, tinted
			under a gap in cover on the record.
		</p>
		<AvailableDoulaRows {doulas} {isTinted} {busyId} onPut={(doula) => (busyId = busyId === doula.staffId ? '' : doula.staffId)} onOffer={noop} />
	</section>
</stack-l>
