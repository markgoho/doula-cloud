<script lang="ts">
	import HourVisits from '#lib/components/molecules/HourVisits.svelte';
	import type { HourVisit } from '#lib/components/molecules/HourVisits.types.js';

	const visit = (visitId: string, overrides: Partial<HourVisit> = {}): HourVisit => ({
		visitId,
		minutes: 240,
		kind: 'daytime',
		when: 'Mon Dec 14, 1:00pm',
		at: '2026-12-14T18:00:00Z',
		name: 'Priya Raman',
		personId: 'priya',
		...overrides
	});
	const few = [
		visit('a', { minutes: 480, kind: 'overnight', when: 'Thu Dec 17, 10:00pm', at: '2026-12-18T03:00:00Z', name: 'Persephone Vandermeulen-Achterberg, CD(DONA)', personId: 'persephone' }),
		visit('b', { minutes: 40, when: undefined, at: undefined }),
		visit('c')
	];
	const many = Array.from({ length: 30 }, (_, index) => visit(`many-${index}`));
</script>

<stack-l space="var(--space-6)">
	<h1>Hour visits</h1>
	<p>The Visits that used an Engagement's hours, with the newest twelve first.</p>

	<section>
		<h2>Three Visits</h2>
		<HourVisits visits={few} noun="Visits" />
	</section>

	<section>
		<h2>Thirty Visits</h2>
		<HourVisits visits={many} noun="visits" />
	</section>
</stack-l>
