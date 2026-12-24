<script lang="ts">
	import { readTerms } from '#lib/contractProse.js';
	import ContractTemplateEditor from '#lib/components/organisms/ContractTemplateEditor.svelte';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): the
	 * terms are a Practice's own prose, so a long section name, a four-figure
	 * fee and a pasted link all land in them.
	 */
	const prose =
		'This agreement is between {{practice_name}} and {{client_name}}.\n\n## What a doula from our Practice does and does not do for you\n\n• Stays with you at home\n• Reads the birth plan at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake\n\n## Paying\n\nThe price is {{price}}, due by [due weeks] weeks.';
	let terms = $state(readTerms(prose));
</script>

<stack-l space="var(--space-6)">
	<h1>Contract template editor</h1>

	<section>
		<h2>Default</h2>
		<ContractTemplateEditor bind:terms />
	</section>
</stack-l>
