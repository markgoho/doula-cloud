<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isChanging?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [{ name: 'Change the request', props: { isChanging: true } }];

	export const hasModal = true;
</script>

<script lang="ts">
	import VisitRequestDrawer from '#lib/components/organisms/VisitRequestDrawer.svelte';
	import type { NonEmpty } from '#lib/nonEmpty.js';

	let { isChanging = false }: Properties = $props();

	const askableDay = (index: number) => new Date(Date.UTC(2026, 11, 17 + index, 12)).toISOString().slice(0, 10);
	const askableDays: NonEmpty<string> = [askableDay(0), ...Array.from({ length: 13 }, (_, index) => askableDay(index + 1))];
	const request = {
		id: 'request',
		days: askableDays.slice(2, 4),
		timesOfDay: ['morning' as const],
		note: 'Could we go over the birth plan again?',
		requestedAt: '2026-12-17T15:00:00Z'
	};

	let isOpen = $state(true);
</script>

<stack-l space="var(--space-6)">
	<h1>Visit request drawer</h1>

	<section>
		<h2>A Client asks for a visit</h2>
		<p>
			The next 14 days in equal boxes, two to a line in a narrow drawer and more as it widens, then a
			time of day and a note. The person who picks the day is named under the heading.
		</p>
		<VisitRequestDrawer
			bind:open={isOpen}
			engagementId="engagement"
			request={isChanging ? request : undefined}
			{askableDays}
			who={{ name: 'Priya Raman', firstName: 'Priya', isPerson: true }}
			onSaved={() => {}}
			onMovedOn={() => {}}
		/>
	</section>
</stack-l>
