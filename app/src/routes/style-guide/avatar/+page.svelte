<script lang="ts">
	import Avatar, { initialsOf } from '#lib/components/atoms/Avatar.svelte';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): a
	 * hyphenated double-barreled surname beside a three-word name, because
	 * the name renders next to the circle here and it is the name, not the
	 * circle, that decides how wide this row gets.
	 */
	const sizes = ['xs', 'sm', 'md', 'lg', 'xl'] as const;

	const people = [
		{ firstName: 'Priya', lastName: 'Raman', id: 'priya' },
		{ firstName: 'Bethany', lastName: 'Kroll', id: 'bethany' },
		{ firstName: 'Rowan', lastName: 'Ellis', id: 'a' },
		{ firstName: 'Marisol', lastName: 'Terrazas', id: 'b' },
		{ firstName: 'Joss', lastName: 'Ng', id: 'e' }
	];

	const names = [
		{ firstName: 'Anne-Marie', lastName: 'Ochieng-Whitfield' },
		{ firstName: 'Renata Chiamaka', lastName: 'Okonkwo-Adeyemi' },
		{ firstName: 'Prince', lastName: '' },
		{ firstName: 'dee', lastName: 'marchetti' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Avatar</h1>

	<section>
		<h2>Initials, taken from the two name fields</h2>
		<p>
			The initials are worked out here rather than served: both names are already on the wire, and a
			second field holding two letters of them is a copy that can go stale. One letter from the
			first name and one from the last, so a name of several words never splits on a space and never
			adds a third letter to a 34px circle.
		</p>
		<cluster-l space="var(--space-5)" align="center">
			{#each names as { firstName, lastName } (`${firstName} ${lastName}`)}
				<cluster-l space="var(--space-2)" align="center">
					<Avatar {firstName} {lastName} />
					<span>{firstName} {lastName} &rarr; {initialsOf(firstName, lastName)}</span>
				</cluster-l>
			{/each}
		</cluster-l>
	</section>

	<section>
		<h2>Sizes</h2>
		<cluster-l space="var(--space-4)" align="center">
			{#each sizes as size (size)}
				<Avatar firstName="Priya" lastName="Raman" {size} personId="priya" />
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
			{#each people as { firstName, lastName, id } (id)}
				<cluster-l space="var(--space-2)" align="center">
					<Avatar {firstName} {lastName} size="md" personId={id} />
					<span>{firstName} {lastName}</span>
				</cluster-l>
			{/each}
			<cluster-l space="var(--space-2)" align="center">
				<Avatar firstName="Millie" lastName="Boyd" size="md" />
				<span>Neutral, no id</span>
			</cluster-l>
		</cluster-l>
	</section>

	<section>
		<h2>It never carries the identity on its own</h2>
		<p>
			The circle is <code>aria-hidden</code> in every case. The person's name is always beside it in
			real text, so announcing two initials as well would only repeat a worse version of the same
			fact.
		</p>
	</section>
</stack-l>
