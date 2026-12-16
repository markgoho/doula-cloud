<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isAlone?: boolean;
		isPacked?: boolean;
	}

	/*
	 * A record's smallest list: one fact, as a Completed record nobody is
	 * on has when the care phase is all there is to say (#3040). Packed, the
	 * row a record's header draws, its cells sitting together (#3213).
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Record facts, one fact', props: { isAlone: true } },
		{ name: 'Record facts, packed as a record header', props: { isPacked: true } },
	];
</script>

<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import { callHref } from '#lib/contactDetails.js';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	let { isAlone = false, isPacked = false }: Properties = $props();

	/*
	 * The longest realistic values beside short ones (ADR-0025): four
	 * Doulas with double-barreled names, a due day with its weeks, and a
	 * richer cell, which takes the room the plain ones leave.
	 */
	const labeled: RecordFact[] = [
		{ label: 'Care', value: 'Active' },
		{ label: 'Due', value: 'Mar 1, 2027', datetime: '2027-03-01', more: '37 weeks' },
		{ label: 'Pregnancy', rich: pregnancy, isWide: true },
		{
			label: 'Doulas',
			value: 'Persephone Vandermeulen-Achterberg, Anne-Marie Ochieng-Whitfield, Bo Ng, Priya Raman',
			isGrowing: true
		}
	];

	const quietFacts: RecordFact[] = [
		{ label: 'Visit', icon: 'calendar-blank', value: 'Dec 18, 10:00am', href: '#visits' },
		{ label: 'Offers', icon: 'handshake', value: 'Offers, none open', href: '#offers', isQuiet: true },
		{ label: 'Payer', icon: 'credit-card', value: 'Payer, private pay', href: '#payer', isQuiet: true }
	];

	const unlabeled: RecordFact[] = [
		{ label: 'Phone', icon: 'phone-call', value: '(585) 555-0142', href: callHref('(585) 555-0142') },
		{ label: 'Visit', icon: 'calendar-blank', value: 'Dec 18, 10:00am' },
		{ label: 'Invoice', icon: 'receipt', value: '$750.00, due Dec 29', href: '#invoice' },
		{ label: 'Invoice overdue', icon: 'receipt', value: '$1,000.00, 62 days overdue', tone: 'overdue' },
		{ label: 'Contract', icon: 'signature', value: 'Not signed', tone: 'attention' },
		{ label: 'Doulas', lead: doulas, value: 'Priya, Bethany' },
		{
			label: 'Address',
			icon: 'tag',
			value: '418 Meigs Street, Apartment 3B, Rochester, New York 14607-1234'
		}
	];
</script>

{#snippet pregnancy()}
	<span>37 weeks, due Mar 1, 2027</span>
{/snippet}

{#snippet doulas()}
	<Avatar firstName="Priya" lastName="Raman" size="xs" personId="priya" />
	<Avatar firstName="Bethany" lastName="Kroll" size="xs" personId="bethany" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Record facts</h1>

	<section>
		<h2>Facts with a label over the value</h2>
		<RecordFacts facts={isAlone ? labeled.slice(0, 1) : labeled} {isPacked} />
	</section>

	<section>
		<h2>Facts without a visible label: an icon, then the value</h2>
		<RecordFacts facts={isAlone ? unlabeled.slice(0, 1) : unlabeled} {isPacked} />
	</section>

	<section>
		<h2>The same facts stacked in a tinted card</h2>
		<RecordFacts facts={isAlone ? unlabeled.slice(0, 1) : unlabeled} arrangement="card" />
	</section>

	<section>
		<h2>Facts that say nothing, behind More</h2>
		<RecordFacts facts={quietFacts} arrangement="card" />
	</section>
</stack-l>
