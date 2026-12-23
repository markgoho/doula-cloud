<script lang="ts">
	import BookDoulaButton from '#lib/components/molecules/BookDoulaButton.svelte';

	const done = async () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>Book Doula button</h1>

	<section>
		<h2>The family's pick</h2>
		<BookDoulaButton name="Persephone Adeyemi-Wollstonecraft" isPrimary onBook={done} />
	</section>

	<section>
		<h2>Another Doula who is available</h2>
		<BookDoulaButton name="Renata Chiamaka Okonkwo-Adeyemi" isPrimary={false} onBook={done} />
	</section>
</stack-l>
