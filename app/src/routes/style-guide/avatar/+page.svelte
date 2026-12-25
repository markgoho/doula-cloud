<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import { HUE_NAMES, PERSON_HUES, rememberDoulaColors } from '#lib/personHue.js';
	import { rememberPictureAddress } from '#lib/personPictures.svelte.js';

	const sizes = ['xs', 'sm', 'md', 'lg', 'xl'] as const;

	// A picture drawn here, an SVG data address: it needs no request, and no real person's face.
	const drawn = (top: string, bottom: string) =>
		`data:image/svg+xml;utf8,${encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="25" r="11" fill="#fbf1ea"/><ellipse cx="32" cy="62" rx="22" ry="18" fill="#fbf1ea"/></svg>`
		)}`;
	rememberPictureAddress('style-guide-picture', drawn('#e9967a', '#b4506e'));
	rememberPictureAddress('style-guide-picture-wide', drawn('#78b4aa', '#286478'));
	rememberPictureAddress('style-guide-broken', 'data:text/plain,not-a-picture');

	rememberDoulaColors(PERSON_HUES.map((color) => ({ name: `style-guide-${color}`, color })));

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
			circle holds, so a picture a person adds shows wherever the icon would.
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
			Until a color is picked for a Doula, the hue is a stable function of the person's id, never
			of a list position, and it never says a status. The caller decides who is colored: the Clients of a one-doula Practice, the Doulas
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
		<h2>The colors a Doula can be given</h2>
		<cluster-l space="var(--space-4)" align="center">
			{#each PERSON_HUES as hue (hue)}
				<cluster-l space="var(--space-2)" align="center">
					<Avatar size="md" personId="style-guide-{hue}" />
					<span>{HUE_NAMES[hue]}</span>
				</cluster-l>
			{/each}
		</cluster-l>
	</section>

	<section>
		<h2>A picture, over the icon</h2>
		<p>
			A Staff member can add a picture of themselves. It lies over the icon, which is always drawn
			underneath, so the circle never changes size or color while the picture is on its way, and a
			picture that does not load leaves the icon alone. <code>pictureOf</code> names who the picture
			is of; <code>personId</code> still decides the hue.
		</p>
		<cluster-l space="var(--space-4)" align="center">
			{#each sizes as size (size)}
				<Avatar {size} personId="priya" pictureOf="style-guide-picture" />
			{/each}
		</cluster-l>
		<cluster-l space="var(--space-4)" align="center">
			<cluster-l space="var(--space-2)" align="center">
				<Avatar size="md" personId="lena" pictureOf="style-guide-picture-wide" />
				<span>With a picture</span>
			</cluster-l>
			<cluster-l space="var(--space-2)" align="center">
				<Avatar size="md" personId="bethany" />
				<span>With none</span>
			</cluster-l>
			<cluster-l space="var(--space-2)" align="center">
				<Avatar size="md" personId="joss" pictureOf="style-guide-broken" />
				<span>A picture that does not load</span>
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
