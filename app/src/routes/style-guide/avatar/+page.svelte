<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';

	const sizes = ['xs', 'sm', 'md', 'lg', 'xl'] as const;

	const people = [
		{ name: 'Priya Raman', id: 'priya' },
		{ name: 'Bethany Kroll', id: 'bethany' },
		{ name: 'Rowan Ellis', id: 'a' },
		{ name: 'Marisol Terrazas', id: 'b' },
		{ name: 'Joss Ng', id: 'e' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Avatar</h1>

	<section>
		<h2>A person icon, in a hue</h2>
		<p>
			The circle holds a person icon and never letters: the name stands beside it in real text, and
			a circle on its own gets its name from the control around it. One component decides what the
			circle holds, so a picture a person uploads can replace the icon there later.
		</p>
	</section>

	<section>
		<h2>Sizes</h2>
		<cluster-l space="var(--space-4)" align="center">
			{#each sizes as size (size)}
				<Avatar {size} personId="priya" />
			{/each}
		</cluster-l>
	</section>

	<section>
		<h2>A hue per person, and a neutral one</h2>
		<p>
			The hue is a stable function of the person's id, never of a list position, and it never says
			a status. The caller decides who is colored: the Clients of a one-doula Practice, the Doulas
			of a larger one. Two people can share a hue; the name is always beside the circle.
		</p>
		<cluster-l space="var(--space-4)" align="center">
			{#each people as { name, id } (id)}
				<cluster-l space="var(--space-2)" align="center">
					<Avatar size="md" personId={id} />
					<span>{name}</span>
				</cluster-l>
			{/each}
			<cluster-l space="var(--space-2)" align="center">
				<Avatar size="md" />
				<span>Neutral, no id</span>
			</cluster-l>
		</cluster-l>
	</section>

	<section>
		<h2>It never carries the identity on its own</h2>
		<p>
			The circle is <code>aria-hidden</code> in every case. The person's name is always beside it in
			real text.
		</p>
	</section>
</stack-l>
