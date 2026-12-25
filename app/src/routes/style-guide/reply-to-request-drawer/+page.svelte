<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import ReplyToRequestDrawer from '#lib/components/organisms/ReplyToRequestDrawer.svelte';

	let isOpen = $state(true);
</script>

<stack-l space="var(--space-6)">
	<h1>Reply to request drawer</h1>

	<section>
		<h2>Reply, and close the request</h2>
		<p>A Message to the Client, with a box to close the request in the same step. If someone answered first, the reply is kept and sent as a plain Message.</p>
		<ReplyToRequestDrawer
			bind:open={isOpen}
			practiceId="practice"
			request={{
				id: 'request',
				engagementId: 'care',
				clientId: 'client',
				clientName: 'Quinn Bishop',
				days: ['2026-12-18'],
				timesOfDay: [],
				note: '',
				requestedAt: '2026-12-14T15:00:00Z',
				doulas: []
			}}
			onSent={() => {}}
			onMovedOn={() => {}}
		/>
	</section>
</stack-l>
