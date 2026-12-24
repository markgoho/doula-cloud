<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isWorstCase?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [{ name: 'Visit requests, the most one holds', props: { isWorstCase: true } }];
</script>

<script lang="ts">
	import VisitRequestCards from '#lib/components/organisms/VisitRequestCards.svelte';
	import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';

	let { isWorstCase = false }: Properties = $props();

	const request = (overrides: Partial<StaffVisitRequest>): StaffVisitRequest => ({
		id: 'request',
		engagementId: 'care',
		clientId: 'client',
		clientName: 'Quinn Bishop',
		days: ['2026-12-18', '2026-12-21', '2026-12-22'],
		timesOfDay: ['morning'],
		note: 'Could we go over the birth plan again?',
		requestedAt: '2026-12-14T15:00:00Z',
		doulas: [{ staffId: 'priya', name: 'Priya Raman' }],
		...overrides
	});

	const typical = [
		request({ days: ['2026-12-19', '2026-12-20', '2026-12-22'] }),
		request({ id: 'second', clientId: 'second', clientName: 'Jordan Client', days: ['2026-12-19'], timesOfDay: [], note: '', doulas: [] }),
		request({ id: 'third', clientId: 'third', clientName: 'Sam Rivera', days: ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-03'], note: 'x'.repeat(120), doulas: [] }),
		request({ id: 'fourth', clientId: 'fourth', clientName: 'Robin Hale', note: 'Mornings are best.\nMy mother is here that week.\nShe would like to meet you.\n\nWe have the car seat now. Could you look at it with us?' })
	];
	const every = Array.from({ length: 14 }, (_, index) => `2026-12-${String(18 + index).padStart(2, '0')}`);
	const worst = [
		request({
			clientName: 'Anne-Marie Ochieng-Whitfield',
			days: every,
			timesOfDay: ['morning', 'afternoon', 'evening'],
			note: 'We would love time together this week or next. '.repeat(11).trim(),
			doulas: [{ staffId: 'persephone', name: 'Persephone Vandermeulen-Achterberg, CD(DONA)' }]
		})
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Visit request cards</h1>

	<section>
		<h2>{isWorstCase ? 'A request with every day, every time and a long note' : 'Waiting for an answer'}</h2>
		<p>
			One orange card for each Client who asked: the days and time of day, the note, and with several Doulas who is on the care. Add a Visit
			is offered only to someone who may add one.
		</p>
		<VisitRequestCards
			requests={isWorstCase ? worst : typical}
			hasManyDoulas
			canAdd
			recordHref={() => '#'}
			onAdd={() => {}}
			onReply={() => {}}
		/>
	</section>

	<section>
		<h2>Without Add a Visit</h2>
		<VisitRequestCards requests={typical.slice(0, 1)} canAdd={false} onAdd={() => {}} onReply={() => {}} />
	</section>
</stack-l>
