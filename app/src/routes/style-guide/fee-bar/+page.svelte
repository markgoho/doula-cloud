<script lang="ts">
	import FeeBar from '#lib/components/molecules/FeeBar.svelte';

	const some = [
		{ kind: 'paid' as const, label: 'Paid', cents: 90_000, words: 'Paid $900' },
		{ kind: 'left' as const, label: 'Left to bill', cents: 90_000, words: 'Left to bill $900' }
	];
	const every = [
		{ kind: 'paid' as const, label: 'Paid', cents: 387_550, words: 'Paid $3,875.50' },
		{ kind: 'refunded' as const, label: 'Refunded', cents: 37_450, words: 'Refunded $374.50' },
		{ kind: 'late' as const, label: 'Late', cents: 425_000, words: 'Late $4,250' },
		{ kind: 'owed' as const, label: 'Owed', cents: 125_000, words: 'Owed $1,250' },
		{ kind: 'written_off' as const, label: 'Written off', cents: 25_000, words: 'Written off $250' },
		{ kind: 'left' as const, label: 'Left to bill', cents: 250_000, words: 'Left to bill $2,500' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Fee bar</h1>
	<section>
		<h2>Half paid</h2>
		<FeeBar priceCents={180_000} parts={some} />
	</section>
	<section>
		<h2>Every part</h2>
		<FeeBar priceCents={1_250_000} parts={every} />
	</section>
</stack-l>
