<!--
@component
The graph of doulas enrolled in New York Medicaid, from counts.ts.
-->
<script lang="ts">
	import CountsGraph from '../CountsGraph.svelte';
	import { allCounts, CEILING, directoryCounts, pilotCount, scale, slideCounts } from './counts.js';

	const at = (date: string) => allCounts.find((count) => count.date === date)!;
	const opening = at('2024-04-09');
	const peak = at('2025-01-31');
	const dip = at('2025-02-28');
	const latest = at('2026-12-18');
</script>

<CountsGraph
	title="Doulas enrolled in New York Medicaid"
	note="Each dot is a count the state published. The dashed line covers months with no count."
	description={`Line graph. ${opening.doulas} doulas were enrolled in April 2024 and ${latest.doulas} in December 2026, with one drop, from ${peak.doulas} to ${dip.doulas}, in February 2025. The table of every count is further down the page.`}
	{scale}
	ticks={[0, 100, 200, 300, 400, CEILING]}
	years={['2023', '2024', '2025', '2026']}
	counts={allCounts}
	lines={[
		{ counts: slideCounts },
		{ counts: [...slideCounts.slice(-1), ...directoryCounts.slice(0, 1)], isGap: true },
		{ counts: directoryCounts }
	]}
	change={{ date: '2024-03-01', text: 'Every county can enroll' }}
	words={[
		{ count: pilotCount, side: 'above', from: 'start', text: 'Erie County pilot' },
		{ count: opening, side: 'below', from: 'start' },
		{ count: peak, side: 'above', from: 'end' },
		{ count: dip, side: 'below', from: 'start', text: 'Renewal deadline for pilot doulas' },
		{ count: latest, side: 'above', from: 'end' }
	]}
/>
