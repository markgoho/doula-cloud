<script lang="ts">
	import MedicaidInvoiceBlock from '#lib/components/organisms/MedicaidInvoiceBlock.svelte';
	import type { MedicaidBlock } from '#lib/invoice.js';

	const notCovered = [
		'Placenta encapsulation',
		'Childbirth education classes',
		'Lactation consultation by a certified lactation consultant',
		'Travel outside the member’s county of residence'
	];
	const owner: MedicaidBlock = { blocked: true, program: 'New York Medicaid', canOverride: true, notCovered };
	const staff: MedicaidBlock = { blocked: true, program: 'New York Medicaid', canOverride: false, notCovered };
</script>

<stack-l space="var(--space-6)">
	<h1>Medicaid invoice block</h1>
	<p>What stands in Create Invoice's place on an Engagement with a Medicaid Payer.</p>

	<section>
		<h2>An Owner, who may state a service the program does not cover</h2>
		<MedicaidInvoiceBlock block={owner} onOverride={async () => {}} />
	</section>

	<section>
		<h2>An Admin or a Doula</h2>
		<MedicaidInvoiceBlock block={staff} onOverride={async () => {}} />
	</section>
</stack-l>
