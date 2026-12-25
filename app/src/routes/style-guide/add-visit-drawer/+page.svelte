<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isCareKnown?: boolean;
	}

	export const variants: readonly DemoVariant<Properties>[] = [{ name: 'Add a Visit, on a piece of care', props: { isCareKnown: true } }];

	export const hasModal = true;
</script>

<script lang="ts">
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';

	let { isCareKnown = false }: Properties = $props();

	let isOpen = $state(true);
</script>

<stack-l space="var(--space-6)">
	<h1>Add visit drawer</h1>

	<section>
		<h2>Whose care, then when</h2>
		<p>
			From the Schedule it asks whose care first, one press on a row. On a piece of care the care is
			known, so it asks only the day, the time and, where there is a choice, the Doula; the day and
			the time may both be left empty there.
		</p>
		<AddVisitDrawer
			bind:open={isOpen}
			practiceId="practice"
			callerStaffId="staff"
			canName={false}
			doesCallerJoin={false}
			timeZone="America/New_York"
			now={new Date('2026-12-16T13:00:00Z')}
			zoneHint="Eastern Time"
			day=""
			knownEngagementId={isCareKnown ? 'care' : undefined}
			isDayOptional={isCareKnown}
			onAdded={() => {}}
		/>
	</section>
</stack-l>
