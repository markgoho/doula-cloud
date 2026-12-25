<script lang="ts">
	import MedicaidInvoiceBlock from '#lib/components/organisms/MedicaidInvoiceBlock.svelte';
	import type { MedicaidBlock } from '#lib/invoice.js';

	const notCovered = [
		'Placenta encapsulation',
		'Childbirth education classes',
		'Lactation consultation by a certified lactation consultant',
		'Travel outside the member’s county of residence'
	];
	const mayState: MedicaidBlock = { blocked: true, program: 'New York Medicaid', canOverride: true, notCovered };
	const doula: MedicaidBlock = { blocked: true, program: 'New York Medicaid', canOverride: false, notCovered };
</script>

<stack-l space="var(--space-6)">
	<h1>Medicaid invoice block</h1>
	<p>What stands in Create Invoice's place on an Engagement with a Medicaid Payer.</p>

	<section>
		<h2>An Owner or an Admin, who may state a service the program does not cover</h2>
		<MedicaidInvoiceBlock block={mayState} onOverride={async () => {}} />
	</section>

	<section>
		<h2>A Doula</h2>
		<MedicaidInvoiceBlock block={doula} onOverride={async () => {}} />
	</section>
</stack-l>
