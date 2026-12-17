<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isSolo?: boolean;
		picked?: string;
	}

	/*
	 * A Practice of one has no Doulas panel, so two panels fill the width; a
	 * row open puts the panels away for the names of that panel's other rows.
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Record panels, a Practice of one', props: { isSolo: true } },
		{ name: 'Record panels, a row open', props: { picked: 'invoices' } }
	];
</script>

<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import RecordPanels, { type Panel } from '#lib/components/molecules/RecordPanels.svelte';

	let { isSolo = false, picked }: Properties = $props();

	const panels = $derived<Panel[]>([
		{
			id: 'care',
			heading: 'Care',
			status: 'Active',
			act: endCare,
			gist: { text: 'Nobody on call now', tone: 'attention' },
			rows: [
				{ name: 'Visits', icon: 'calendar-blank', href: '#visits', value: 'Sun Dec 20' },
				{ name: 'On call', icon: 'phone-call', href: '#on-call', value: 'Nobody on call now', tone: 'attention' },
				{ name: 'Birth Plan', icon: 'clipboard-text', href: '#birth-plan', value: '13 of 15' },
				{ name: 'Care Plan', icon: 'notebook', href: '#care-plan' },
				{ name: 'Birth outcome', icon: 'bookmark-simple', href: '#birth-outcome' },
				{ name: 'Kind of care', icon: 'hand-heart', href: '#kind-of-care', value: 'Birth' }
			]
		},
		{
			id: 'billing',
			heading: 'Billing',
			gist: { text: '$1,000.00 overdue', tone: 'overdue' },
			rows: [
				{ name: 'Contract', icon: 'signature', href: '#contract', value: 'Signed' },
				{ name: 'Invoices', icon: 'receipt', href: '#invoices', value: '$1,000.00 overdue', tone: 'overdue' },
				{ name: 'Payer', icon: 'credit-card', href: '#payer', value: 'Private pay' },
				{ name: 'Superbills', icon: 'file-text', href: '#superbills' },
				{ name: 'Claims', icon: 'file-text', href: '#claims', value: 'Could not be read', tone: 'overdue' }
			]
		},
		...(isSolo
			? []
			: [
					{
						id: 'doulas',
						heading: 'Doulas',
						act: change,
						gist: { text: 'Persephone Adeyemi-Wollstonecraft, Bo Ng' },
						rows: [
							{ name: 'Persephone Adeyemi-Wollstonecraft', avatar: { name: 'Persephone Adeyemi-Wollstonecraft', personId: 'persephone' } },
							{ name: 'Bo Ng', avatar: { name: 'Bo Ng', personId: 'bo' } },
							{ name: 'Offers', icon: 'handshake' as const, href: '#offers', value: '1 open' },
							{ name: 'Doula fees', icon: 'hand-coins' as const, href: '#doula-fees' }
						]
					}
				])
	]);
</script>

{#snippet endCare()}
	<Button label="End care" variant="secondary" size="sm" />
{/snippet}

{#snippet change()}
	<Button label="Change" variant="secondary" size="sm" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Record panels</h1>
	<RecordPanels {panels} {picked} />
</stack-l>
