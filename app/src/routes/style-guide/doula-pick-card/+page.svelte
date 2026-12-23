<script lang="ts">
	import DoulaPickCard from '#lib/components/organisms/DoulaPickCard.svelte';

	const persephone = { id: 'of_a', name: 'Persephone Adeyemi-Wollstonecraft', isPicked: false, isAvailable: true };
	const renata = { id: 'of_b', name: 'Renata Chiamaka Okonkwo-Adeyemi', isPicked: false, isAvailable: true };
	const onPick = async () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>Doula pick card</h1>

	<DoulaPickCard pick={{ doulas: [persephone, renata] }} {onPick} />

	<DoulaPickCard pick={{ doulas: [{ ...persephone, isPicked: true }, renata] }} {onPick} />

	<DoulaPickCard pick={{ doulas: [{ ...persephone, isPicked: true, isAvailable: false }, renata] }} {onPick} />
</stack-l>
