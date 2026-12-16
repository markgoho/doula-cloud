<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import PanelHeader from '#lib/components/molecules/PanelHeader.svelte';
</script>

{#snippet person()}
	<Avatar firstName="Quinn" lastName="Dunmore" size="lg" personId="q" />
{/snippet}
{#snippet longPerson()}
	<Avatar firstName="Persephone" lastName="Adeyemi-Wollstonecraft" size="lg" personId="p" />
{/snippet}
{#snippet away()}
	<IconCircle icon="calendar-blank" tone="attention" size="lg" />
{/snippet}
{#snippet open()}
	<Link href="#record" label="Open record" variant="outline" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Panel header</h1>

	<p>
		What heads a two-layer page's panel: an Avatar or a toned icon, the name as the heading, one
		muted line, a Badge beside the name where the item has a state, and the actions that belong to
		the header.
	</p>

	<section>
		<h2>A person with a state</h2>
		<PanelHeader
			name="Quinn Dunmore"
			line="30 weeks, due Feb 20"
			badge={{ label: '62 days overdue', variant: 'error', icon: 'receipt' }}
			lead={person}
		/>
	</section>

	<section>
		<h2>With an action beside</h2>
		<PanelHeader name="Millie Boyd" line="37 weeks, due Jan 4" lead={person} actions={open} />
	</section>

	<section>
		<h2>An icon, no line</h2>
		<PanelHeader name="January 10 and 11" lead={away} />
	</section>

	<section>
		<h2>The longest name, with a state and an action</h2>
		<PanelHeader
			name="Persephone Adeyemi-Wollstonecraft"
			line="30 weeks, due Feb 20"
			badge={{ label: '62 days overdue', variant: 'error', icon: 'receipt' }}
			lead={longPerson}
			actions={open}
		/>
	</section>
</stack-l>
