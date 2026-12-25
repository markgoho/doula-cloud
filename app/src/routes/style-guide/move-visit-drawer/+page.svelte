<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isScheduled?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [{ name: 'Move the Visit, a Visit with no day', props: { isScheduled: false } }];

	export const hasModal = true;
</script>

<script lang="ts">
	import MoveVisitDrawer from '#lib/components/organisms/MoveVisitDrawer.svelte';

	let { isScheduled = true }: Properties = $props();

	let isOpen = $state(true);
	const visit = $derived({ visitId: 'visit', engagementId: 'care', scheduledAt: isScheduled ? '2026-12-17T19:30:00Z' : undefined });
</script>

<stack-l space="var(--space-6)">
	<h1>Move visit drawer</h1>

	<section>
		<h2>Move or Schedule</h2>
		<p>
			The one place a Visit's day changes, on the Schedule and on a piece of care. A Visit with a day
			is moved; one without is given its first. Where the Visit can be unscheduled again, "Clear the
			day" sits after Cancel.
		</p>
		<MoveVisitDrawer
			bind:open={isOpen}
			practiceId="practice"
			{visit}
			description={isScheduled ? 'Thu, Dec 17, 2:30pm, Priya Raman' : 'Not yet scheduled, Priya Raman'}
			timeZone="America/New_York"
			zoneHint="Eastern Time"
			canClear
			onMoved={() => {}}
		/>
	</section>
</stack-l>
