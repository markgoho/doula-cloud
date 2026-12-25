<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import StaffFeedback from '#lib/components/organisms/StaffFeedback.svelte';

	/*
	 * Static wiring, no real send: `onSend` never reaches `#lib/api.js`
	 * (StaffFeedback owns no network call of its own, #1527), so a click
	 * on Send here is harmless -- the same shape the Refund payment form
	 * page takes for its own `onConfirm`. The avatar menu's row is what
	 * opens it in the shell; here a button stands in for that row.
	 */
	let underPractice = $state<StaffFeedback>();
	let underAccount = $state<StaffFeedback>();
</script>

<stack-l space="var(--space-6)">
	<h1>Staff feedback</h1>

	<section>
		<h2>Under a Practice</h2>
		<p>The drawer, and the role/Practice line in its disclosure.</p>
		<Button label="Tell us what you think" variant="secondary" onClick={() => underPractice?.open()} />
		<StaffFeedback
			bind:this={underPractice}
			email="jordan@fingerlakesbirth.example"
			practiceName="Finger Lakes Birth Collective"
			roles={['owner']}
			onSend={async () => {}}
		/>
	</section>

	<section>
		<h2>Under /account, with no Practice</h2>
		<p>No role or Practice in the disclosure.</p>
		<Button label="Tell us what you think" variant="secondary" onClick={() => underAccount?.open()} />
		<StaffFeedback
			bind:this={underAccount}
			email="jordan@fingerlakesbirth.example"
			onSend={async () => {}}
		/>
	</section>
</stack-l>
