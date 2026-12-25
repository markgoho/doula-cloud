<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import FeedbackDrawer from '#lib/components/organisms/FeedbackDrawer.svelte';

	/*
	 * Static wiring, no real send: `onSend` never reaches `#lib/api.js`, so a
	 * click on Send here is harmless, as on the Staff feedback page. A button
	 * stands in for the avatar menu's row that opens it in a shell.
	 */
	let withRole = $state<FeedbackDrawer>();
	let withoutRole = $state<FeedbackDrawer>();
</script>

<stack-l space="var(--space-6)">
	<h1>Feedback drawer</h1>

	<section>
		<h2>With a role and Practice line</h2>
		<Button label="Tell us what you think" variant="secondary" onClick={() => withRole?.open()} />
		<FeedbackDrawer
			bind:this={withRole}
			email="jordan@fingerlakesbirth.example"
			drawerHeading="Send feedback about this portal"
			introText="Finger Lakes Birth Collective uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback."
			destination="This goes to the DoulaCloud team, not to Finger Lakes Birth Collective."
			sentBy="the DoulaCloud team"
			roleAndPractice="Client, Finger Lakes Birth Collective"
			onSend={async () => {}}
		/>
	</section>

	<section>
		<h2>With no role line</h2>
		<Button label="Tell us what you think" variant="secondary" onClick={() => withoutRole?.open()} />
		<FeedbackDrawer
			bind:this={withoutRole}
			email="jordan@fingerlakesbirth.example"
			drawerHeading="Send feedback to DoulaCloud"
			introText="The DoulaCloud team reads every piece of feedback."
			destination="This goes to the DoulaCloud team, not to your Practice."
			sentBy="Mark Goho, who builds DoulaCloud,"
			onSend={async () => {}}
		/>
	</section>
</stack-l>
