<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	type Shown = 'one-doula' | 'many-doulas' | 'on-the-page' | 'short-stretches';

	interface Properties {
		shown?: Shown;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'On call bar, one Doula', props: { shown: 'one-doula' } },
		{ name: 'On call bar, many Doulas', props: { shown: 'many-doulas' } },
		{ name: 'On call bar, as the On call page draws it', props: { shown: 'on-the-page' } },
		{ name: 'On call bar, stretches too short for a name', props: { shown: 'short-stretches' } }
	];
</script>

<script lang="ts">
	import { barSegments, type BarSegment, type BarSource } from '#lib/onCallBar.js';
	import OnCallBar from '#lib/components/organisms/OnCallBar.svelte';

	let { shown = 'many-doulas' }: Properties = $props();

	const today = '2026-12-15';
	const to = '2027-01-18';
	const clock = { timeZone: 'America/New_York', changesAt: '08:00' };

	const whole = { start: '2026-12-01', end: '2027-02-01' };
	const doula = (staffId: string, name: string, from: string, toDay: string) => ({ staffId, name, from, to: toDay });
	const away = (id: string, staffId: string, startsAt: string, endsAt: string) => ({ id, staffId, startsAt, endsAt });

	const solo: { name: string; source: BarSource; due: { day: string; label: string }; clientId: string }[] = [
		{
			name: 'Millie Boyd',
			clientId: 'millie',
			due: { day: '2027-01-04', label: 'Due Jan 4' },
			source: {
				window: whole,
				doulas: [doula('maya', 'Maya Okonkwo', today, '2027-02-01')],
				gaps: [away('g1', 'maya', '2027-01-10T05:00:00Z', '2027-01-12T05:00:00Z')]
			}
		},
		{
			name: 'Casey Estrada-Hollingsworth',
			clientId: 'casey',
			due: { day: '2026-12-16', label: 'Due tomorrow' },
			source: { window: { start: '2026-12-01', end: '2026-12-30' }, doulas: [doula('maya', 'Maya Okonkwo', today, '2026-12-30')], gaps: [] }
		},
		{
			name: 'Tessa Moreau',
			clientId: 'tessa',
			due: { day: '2027-01-29', label: 'Due Jan 29' },
			source: {
				window: { start: '2026-12-29', end: '2027-02-12' },
				doulas: [doula('maya', 'Maya Okonkwo', '2026-12-29', '2027-02-12')],
				gaps: [away('g2', 'maya', '2027-01-10T05:00:00Z', '2027-01-11T05:00:00Z')]
			}
		}
	];

	const many: { name: string; source: BarSource; due: { day: string; label: string } }[] = [
		{
			name: 'Millie Boyd',
			due: { day: '2027-01-04', label: 'Due Jan 4' },
			source: {
				window: whole,
				doulas: [doula('priya', 'Priya Raman', '2026-12-16', '2027-01-03'), doula('bethany', 'Bethany Kroll', '2027-01-04', '2027-02-01')],
				gaps: []
			}
		},
		{
			name: 'Casey Estrada',
			due: { day: '2026-12-16', label: 'Due tomorrow' },
			source: { window: { start: '2026-12-01', end: '2027-01-14' }, doulas: [doula('rowan', 'Rowan Petrosyan', today, '2026-12-23')], gaps: [] }
		},
		{
			name: 'Tamsin Reyes-Montgomery',
			due: { day: '2027-01-09', label: 'Due Jan 9' },
			source: { window: { start: '2026-12-19', end: '2027-02-01' }, doulas: [], gaps: [] }
		}
	];

	const covered = (id: string, startsAt: string, endsAt: string, coveringStaffId: string, coveringStaffName: string) => ({
		...away(id, 'maya', `${startsAt}T05:00:00Z`, `${endsAt}T05:00:00Z`),
		coveringStaffId,
		coveringStaffName
	});
	const short: typeof many = [
		{
			name: 'Millie Boyd',
			due: { day: '2027-01-04', label: 'Due Jan 4' },
			source: {
				window: whole,
				doulas: [doula('maya', 'Maya Okonkwo', today, '2027-02-01')],
				gaps: [
					covered('c1', '2026-12-19', '2026-12-20', 'ortega', 'Maya Ortega'),
					covered('c2', '2026-12-27', '2026-12-29', 'priya', 'Priya Vandermeulen-Achterberg, CD(DONA)'),
					away('c3', 'maya', '2027-01-05T05:00:00Z', '2027-01-06T05:00:00Z'),
					covered('c4', '2027-01-12', '2027-01-13', 'ortega', 'Maya Ortega')
				]
			}
		},
		{
			name: 'Casey Estrada',
			due: { day: '2026-12-22', label: 'Due Dec 22' },
			source: {
				window: whole,
				doulas: [doula('maya', 'Maya Okonkwo', today, '2026-12-26'), doula('priya', 'Priya Raman', '2026-12-26', '2027-02-01')],
				gaps: []
			}
		}
	];

	const manyShown = $derived(shown === 'short-stretches' ? short : many);
	const rows = $derived(
		shown === 'one-doula'
			? solo.map((row) => ({ ...row, hue: row.clientId }))
			: manyShown.map((row) => ({ ...row, hue: undefined }))
	);
	const isOnThePage = $derived(shown === 'on-the-page' || shown === 'short-stretches');
	const headings: Record<Shown, string> = {
		'one-doula': 'One Doula, in the Client’s hue',
		'many-doulas': 'Many Doulas, one hue each',
		'on-the-page': 'Gap worded as its action, due date as the pin alone',
		'short-stretches': 'A line for each Doula whose stretch has no room for a name'
	};
	const heading = $derived(headings[shown]);
	const segmentsOf = (row: { source: BarSource; hue?: string }): BarSegment[] =>
		barSegments(row.source, { today, to, clock, clientHueId: row.hue });
</script>

<stack-l space="var(--space-6)">
	<h1>On call bar</h1>

	<section>
		<h2>
			{heading}
		</h2>
		<p>
			Each stretch and gap has its days on it or in a line under the bar, and where the days can be
			changed a stretch is the link to change them.
		</p>
		<p>
			Each birth over the coming weeks: who is on call when, the due date as a pin, and any days
			nobody is on call as a dashed orange gap. A gap is a button where a way to fill it is passed,
			and a gap of a day is drawn 44px wide where the bar has the room, with nothing covered beside it. The drawing is also its own text:
			a list of the same segments, in words.
		</p>
		<stack-l space="var(--space-3)">
			{#each rows as row, index (row.name)}
				<OnCallBar
					name={row.name}
					segments={segmentsOf(row)}
					from={today}
					{to}
					{today}
					isSolo={shown === 'one-doula'}
					due={row.due}
					axis={index === 0}
					isPinOnly={isOnThePage}
					fillLabel={isOnThePage ? () => 'Add a Doula' : undefined}
					changeDaysHref={isOnThePage ? '#change-days' : undefined}
					onFill={() => {}}
				/>
			{/each}
		</stack-l>
	</section>
</stack-l>
