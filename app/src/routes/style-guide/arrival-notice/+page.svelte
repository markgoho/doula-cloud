<script lang="ts">
	import ArrivalNotice from '#lib/components/molecules/ArrivalNotice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Arrival notice</h1>
	<Text
		text="What the act that led to a page did, said once above it and gone when the page is left. A layout draws it, for a page that does not read the message itself."
	/>
	<ArrivalNotice sample="Two-factor authentication is on. You'll enter a code from your app each time you sign in." />
</stack-l>
