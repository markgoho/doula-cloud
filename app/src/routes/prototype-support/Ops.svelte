<script lang="ts">
	// PROTOTYPE (#2435): the Practice's page in Ops, with one new row and button.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { ENDS, PRACTICE } from './world.js';

	let { onOpen }: { onOpen: () => void } = $props();
	const groups = [
		{ heading: 'Support access', rows: [{ label: 'Given by', value: 'Renata Alvarez' }, { label: 'Ends', value: ENDS }] },
		{ heading: 'Owner', rows: [{ label: 'Name', value: 'Renata Alvarez' }, { label: 'Email', value: 'renata@rootedbirth.example' }] },
		{ heading: 'Practice', rows: [{ label: 'Signed up', value: 'January 4, 2027' }, { label: 'Staff', value: '15' }, { label: 'Stripe', value: 'Connected' }] },
		{ heading: 'Credits', rows: [{ label: 'Held', value: '12' }, { label: 'Births started', value: '58' }] }
	];
</script>

<div class="ops">
	<p class="brand">DoulaCloud operations</p>
	<div class="panel">
		<stack-l space="var(--space-8)">
			<BackLink href="#/practices" label="Back to Practices" />
			<Heading level={1} text={PRACTICE} />
			<div class="groups">
				{#each groups as group, index (group.heading)}
					<section>
						<Heading level={2} variant="card" text={group.heading} />
						<SummaryList rows={group.rows} isCompact />
						{#if index === 0}<div><Button label="Look at this Practice" onClick={onOpen} /></div>{/if}
					</section>
				{/each}
			</div>
		</stack-l>
	</div>
</div>

<style>
	.ops { padding: var(--space-5); min-block-size: 100%; background: var(--color-surface-dim); }
	.brand { font-weight: 600; margin-block-end: var(--space-4); }
	.panel { padding: var(--space-8) var(--space-6); border-radius: 1.25rem; background: var(--color-surface-bright); }
	.groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); gap: var(--space-8) var(--space-12); }
	section { display: flex; flex-direction: column; gap: var(--space-3); min-inline-size: 0; overflow-wrap: anywhere; }
</style>
