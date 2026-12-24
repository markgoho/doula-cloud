<script lang="ts">
	import ContractDetails from '#lib/components/molecules/ContractDetails.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Contract details</h1>

	<section>
		<h2>Details in a line of terms</h2>
		<p><ContractDetails text={'Between {{practice_name}} and {{client_name}}, from {{engagement_start_date}} until {{engagement_end_date}}.'} /></p>
	</section>
</stack-l>
