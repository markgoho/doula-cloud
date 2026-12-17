<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';

	function stay(event: MouseEvent) {
		event.preventDefault();
	}
</script>

{#snippet person()}
	<Avatar firstName="Persephone" lastName="Adeyemi-Wollstonecraft" size="md" personId="p" />
{/snippet}
{#snippet millie()}
	<Avatar firstName="Millie" lastName="Boyd" size="md" personId="m" />
{/snippet}
{#snippet away()}
	<IconCircle icon="calendar-blank" tone="attention" />
{/snippet}
{#snippet money()}
	<IconCircle icon="receipt" tone="overdue" />
{/snippet}
{#snippet sign()}
	<IconCircle icon="signature" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>List row</h1>

	<p>
		One entry of a two-layer page's list: an Avatar or a toned icon, a name, one short status and,
		at the right, an amount. The whole row is the link. The chosen row is white, with no border.
	</p>

	<section class="ground">
		<h2>On the ground</h2>
		<ul>
			<li><ListRow href="#a" name="January 10 and 11" status="Away, no backup" lead={away} isCurrent onClick={stay} /></li>
			<li><ListRow href="#b" name="Persephone Adeyemi-Wollstonecraft" status="$12,450, 62 days overdue" amount="$12,450" isAmountOverdue lead={person} onClick={stay} /></li>
			<li><ListRow href="#c" name="Millie Boyd" status="Due Dec 29" amount="$750" lead={millie} onClick={stay} /></li>
			<li><ListRow href="#d" name="Grace Whitfield" status="Contract unsigned" lead={sign} onClick={stay} /></li>
			<li><ListRow href="#e" name="Quinn Dunmore" lead={money} onClick={stay} /></li>
			<li><ListRow href="#f" name="Lakeside Birth Collective" status="Mark Goho, 3 Staff" amount="2 Credits" badge={{ label: 'Deletion asked for', variant: 'warning' }} lead={millie} onClick={stay} /></li>
		</ul>
	</section>

	<section>
		<h2>A pick list</h2>
		<p>With no address the row is a button: choosing a piece of care in a Drawer.</p>
		<ul>
			<li><ListRow name="Persephone Adeyemi-Wollstonecraft" status="Birth, due Jan 4" lead={person} onClick={stay} /></li>
			<li><ListRow name="Millie Boyd" status="Postpartum" lead={millie} onClick={stay} /></li>
		</ul>
	</section>
</stack-l>

<style>
	.ground {
		padding: var(--space-4);
		border-radius: var(--radius-panel);
		background-color: var(--color-surface);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
