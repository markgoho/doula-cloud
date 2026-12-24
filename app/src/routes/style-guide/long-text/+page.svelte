<script lang="ts">
	import LongText from '#lib/components/atoms/LongText.svelte';

	const typed =
		'I am already on call for two births that month, and the second is a planned home birth an hour south of the city. If either one runs long, Tamsin would be the one who goes without.\n\nMy backup is away until the ninth. The details are at https://example.org/calendars/november-2027/on-call-and-backup-arrangements-for-the-whole-team if you want to check them first. Ask me again for anything from mid-February on, and I will say yes to a day shift before then.';
</script>

<stack-l space="var(--space-6)">
	<h1>Long text</h1>

	<section>
		<h2>Past four lines</h2>
		<p>Words a person typed. The first four lines, and the rest one press away.</p>
		<LongText text={typed} />
	</section>

	<section>
		<h2>All of it shown</h2>
		<p>Where nothing is hidden there is no control.</p>
		<LongText text="I am away that week" />
	</section>
</stack-l>
