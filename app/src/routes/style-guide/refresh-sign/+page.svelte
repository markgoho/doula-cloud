<script lang="ts">
	import RefreshSign from '#lib/components/atoms/RefreshSign.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Refresh sign</h1>

	<section>
		<h2>A page drawn from what was held, reading again behind it</h2>
		<p>
			The line along the panel's top edge, shown once a refresh has run past half a second. The Staff shell
			draws one; a page draws none of its own.
		</p>
		<div class="panel">
			<RefreshSign isRefreshing />
			<Text text="Millie Boyd" />
		</div>
	</section>

	<section>
		<h2>At rest</h2>
		<div class="panel">
			<RefreshSign isRefreshing={false} />
			<Text text="Millie Boyd" />
		</div>
	</section>
</stack-l>

<style>
	.panel {
		position: relative;
		padding: var(--space-6);
		border-radius: var(--radius-panel);
		background-color: var(--color-surface-bright);
		--panel-radius: var(--radius-panel);
	}
</style>
