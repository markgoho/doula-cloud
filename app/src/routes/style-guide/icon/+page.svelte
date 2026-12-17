<script lang="ts">
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { iconManifest } from '#lib/components/atoms/Icon/manifest.js';
</script>

<stack-l space="var(--space-6)">
	<h1>Icon</h1>

	<section>
		<h2>Manifest (24px, regular)</h2>
		<!--
			No hostile value exists for this component (ADR-0025): an Icon takes
			no Practice content, and its label is the manifest name, so the
			longest value it can hold is already the longest name in the
			manifest -- every one of which is rendered here.
		-->
		<cluster-l space="var(--space-4)">
			{#each iconManifest as name (name)}
				<stack-l space="var(--space-1)">
					<Icon {name} label={name} />
					<span>{name}</span>
				</stack-l>
			{/each}
		</cluster-l>
	</section>

	<section>
		<h2>Two weights</h2>
		<cluster-l space="var(--space-4)" align="center">
			<Icon name="house" size={20} label="house, regular" />
			<span>Regular: at rest, at every size</span>
		</cluster-l>
		<cluster-l space="var(--space-4)" align="center">
			<Icon name="house" size={20} weight="fill" label="house, fill" />
			<span>Fill: the current place, and a status</span>
		</cluster-l>
	</section>

	<section>
		<h2>Decorative vs. labeled</h2>
		<cluster-l space="var(--space-4)">
			<Icon name="info" />
			<span>Decorative (no label, aria-hidden)</span>
		</cluster-l>
		<cluster-l space="var(--space-4)">
			<Icon name="info" label="Information" />
			<span>Labeled (role="img", aria-label)</span>
		</cluster-l>
	</section>
</stack-l>
