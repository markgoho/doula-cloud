<script lang="ts">
	import AskedBy from '#lib/components/molecules/AskedBy.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Asked by" />
	<Text text="Who asked and when, with the asker's roles where the answer carries them." tone="variant" />
	<AskedBy staffId="staff-1" name="Persephone Featherstonehaugh-Montgomery" roles={['owner', 'admin', 'doula']}>
		{#snippet when()}11 days ago{/snippet}
	</AskedBy>
	<AskedBy staffId="staff-2" name="Joss Adeyemi">
		{#snippet when()}today{/snippet}
	</AskedBy>
</stack-l>
