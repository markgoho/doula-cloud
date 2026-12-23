<script lang="ts">
	// PROTOTYPE (#3940): the birth the Offers are for.
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import type { Panel } from '#lib/components/molecules/RecordPanels.types.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import OffersPane from './OffersPane.svelte';

	let { moment, confirmed, onConfirm }: { moment: 'form' | 'answers'; confirmed: string | undefined; onConfirm: (name: string) => void } = $props();

	let picked = $state<string | undefined>('offers');
	const isWaiting = $derived(moment === 'answers' && !confirmed);
	const panels = $derived<Panel[]>([
		{
			id: 'care',
			heading: 'Care',
			status: 'Pregnant',
			gist: { text: 'No Visit booked' },
			rows: [
				{ name: 'Visits', icon: 'calendar-blank', value: 'None yet' },
				{ name: 'On call', icon: 'phone-call', value: 'From Feb 28' },
				{ name: 'Birth Plan', icon: 'file-text', value: 'Not started' }
			]
		},
		{
			id: 'billing',
			heading: 'Billing',
			gist: { text: 'Nothing owed' },
			rows: [
				{ name: 'Contract', icon: 'signature', value: 'Signed Dec 22' },
				{ name: 'Invoices', icon: 'receipt', value: 'All paid' }
			]
		},
		{
			id: 'doulas',
			heading: 'Doulas',
			gist: { text: confirmed ?? (isWaiting ? '2 available' : 'No Doula'), tone: confirmed ? undefined : 'attention' },
			rows: [
				confirmed ? { name: confirmed, avatar: { personId: confirmed } } : { name: 'No Doula', icon: 'user-plus', tone: 'attention' },
				{ name: 'Offers', icon: 'handshake', value: confirmed ? 'Booked Jan 5' : (isWaiting ? '2 available, family decides by Jan 8' : 'None yet'), href: '#offers', tone: isWaiting ? 'attention' : undefined }
			]
		}
	]);
</script>

{#snippet lead()}<Avatar size="xl" personId="Hannah Sorensen" />{/snippet}
{#snippet underTitle()}<Text text="Birth, due Mar 14" tone="variant" />{/snippet}
{#snippet offers()}<OffersPane {moment} {confirmed} {onConfirm} />{/snippet}

<RecordDetail
	title="Hannah Sorensen"
	{lead}
	{underTitle}
	sections={[{ heading: 'Offers', content: offers, capsCards: true }]}
	recordPage={{ picked, panels, backLabel: 'Hannah Sorensen', pendingPanels: 3, pendingHome: [], onPick: (id) => {
		if (id === undefined || id === 'offers') picked = id;
	} }}
/>
