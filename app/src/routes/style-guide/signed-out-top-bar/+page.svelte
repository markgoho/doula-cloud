<script lang="ts">
	import SignedOutTopBar from '#lib/components/organisms/SignedOutTopBar.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Signed-out top bar</h1>

	<p>
		The lockup alone, on the soft ground with no bar behind it, as the marketing site's header is.
	</p>

	<!--
		No hostile value exists for this component (ADR-0025): the bar holds
		the lockup and nothing else, so no Practice content can reach it.
	-->
	<SignedOutTopBar />
</stack-l>
