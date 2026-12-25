<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import DeclineOfferDialog from '#lib/components/organisms/DeclineOfferDialog.svelte';

	let isOpen = $state(false);
</script>

<stack-l space="var(--space-6)">
	<h1>Decline offer dialog</h1>

	<section>
		<h2>Default</h2>
		<p>
			The one way an Offer is declined, from every screen that shows one: a stated consequence and a
			reason that may be left empty.
		</p>
		<Button label="Decline" variant="secondary" onClick={() => (isOpen = true)} />
		<DeclineOfferDialog
			bind:open={isOpen}
			practiceName="Rooted Birth Collective of the Finger Lakes"
			onConfirm={async () => {}}
		/>
	</section>
</stack-l>
