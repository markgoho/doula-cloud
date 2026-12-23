<script lang="ts">
	import AvailableOfferActs from '#lib/components/organisms/AvailableOfferActs.svelte';
	import { familyOffers } from '../offerDemo.js';

	const done = async () => {};
	const acts = { onBook: done, onShow: done, onFamilyMet: done, onWithdraw: () => {} };
</script>

<stack-l space="var(--space-6)">
	<h1>Available offer acts</h1>

	<section>
		<h2>The family's pick</h2>
		<AvailableOfferActs offer={familyOffers[0]} name="Persephone Adeyemi-Wollstonecraft" isPrimary {...acts} />
	</section>

	<section>
		<h2>Not met and not shown</h2>
		<AvailableOfferActs
			offer={{ ...familyOffers[0], isFamilyPick: false, isShown: false, familyMetOn: undefined }}
			name="Renata Chiamaka Okonkwo-Adeyemi"
			isPrimary={false}
			{...acts}
		/>
	</section>
</stack-l>
