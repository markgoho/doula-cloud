<script lang="ts">
	import ContractTermsField from '#lib/components/molecules/ContractTermsField.svelte';

	// A Practice's own words with a pasted link in them (ADR-0025).
	let value = $state(
		'The price is {{price}}.\n\n• Half is due when you sign\n• The rest is due by [due weeks] weeks, at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
	);
	let refused = $state('Let us know [days] days ahead.');
</script>

<stack-l space="var(--space-6)">
	<h1>Contract terms field</h1>

	<section>
		<h2>Default</h2>
		<ContractTermsField id="terms-default" label="Paying terms" {value} onInput={(next) => (value = next)} />
	</section>

	<section>
		<h2>Refused</h2>
		<p id="terms-refused-error">Fill in [days] under Canceling</p>
		<ContractTermsField id="terms-refused" label="Canceling terms" value={refused} onInput={(next) => (refused = next)} invalid describedBy="terms-refused-error" />
	</section>
</stack-l>
