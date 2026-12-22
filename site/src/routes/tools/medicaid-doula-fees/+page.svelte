<!--
/tools/medicaid-doula-fees (#3326): pick a state. Plain links to each
state's page, grouped by whether that state's Medicaid pays doulas. No
script: choosing a state is following a link. Copy:
docs/copy/medicaid-doula-fees.md.
-->
<script lang="ts">
	import AboutSection from '#lib/components/AboutSection.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { stateName, statePath, STATUS_HEADINGS, STATUS_ORDER } from '#lib/medicaidFees.js';
	import { STATE_FEES } from '#lib/medicaidFeeStates.js';
	import page from './search.js';

	const groups = STATUS_ORDER.map((status) => ({
		status,
		states: STATE_FEES.filter((fees) => fees.status === status)
	})).filter((group) => group.states.length > 0);
</script>

<SearchPageFrame {page}>
	<p>
		Pick your state. Where Medicaid pays doulas and the state's own documents give the rate, you'll see it, and in
		most of those states you can add up what one client's pregnancy pays. Where Medicaid doesn't pay, you'll see the
		bills about doulas there, or a note you could send your state legislators.
	</p>

	{#each groups as group (group.status)}
		<PageSection heading={STATUS_HEADINGS[group.status]}>
			<ul class="states">
				{#each group.states as fees (fees.code)}
					<li><a href={statePath(fees.code)}>{stateName(fees.code)}</a></li>
				{/each}
			</ul>
		</PageSection>
	{/each}

	<AboutSection />
</SearchPageFrame>

<style>
	.states {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(20 * var(--digit-width))), 1fr));
		gap: var(--space-2) var(--space-4);
		padding: 0;
		list-style: none;
	}
</style>
