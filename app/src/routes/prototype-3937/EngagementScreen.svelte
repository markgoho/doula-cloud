<script lang="ts">
	// PROTOTYPE (#3937): the Engagement record, with its Contract, Hours and Invoices panes.
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import type { Panel, PanelRow } from '#lib/components/molecules/RecordPanels.types.js';
	import InvoiceSection from '#lib/components/organisms/InvoiceSection.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import type { Invoice } from '#lib/invoice.js';
	import ContractPane from './ContractPane.svelte';
	import HoursPane from './HoursPane.svelte';
	import type { Bucket } from './HourCards.svelte';
	import { amountOf, camilleVisits, hannahVisits, laterVisits, money, type CareVisit, type Walk } from './walk.svelte.js';

	export type Moment = 'form' | 'draft' | 'care' | 'birth' | 'adding' | 'raised' | 'ended';
	let { walk, moment, onNext }: { walk: Walk; moment: Moment; onNext: () => void } = $props();

	const panes = { form: 'contract', draft: 'contract', care: 'hours', birth: 'hours', adding: 'hours', raised: 'invoices', ended: 'hours' } as const;
	// Each step is mounted afresh.
	// svelte-ignore state_referenced_locally
	let picked = $state<string | undefined>(panes[moment]);

	const isBirth = $derived(moment === 'birth');
	const name = $derived(isBirth ? 'Hannah Sorensen' : 'Camille Boyd');
	const isUnsigned = $derived(moment === 'form' || moment === 'draft');
	const isRaised = $derived(moment === 'raised' || moment === 'ended');
	const recorded = $derived(walk.recorded ?? (moment === 'care' ? undefined : 180));
	const visits = $derived(
		isBirth
			? hannahVisits
			: [...(moment === 'ended' ? laterVisits : []), ...camilleVisits.map((visit) => (visit.id === 'c6' ? { ...visit, minutes: recorded } : visit))]
	);
	const minutesFor = (visit: CareVisit, kind?: 'day' | 'night') => (kind === undefined || visit.kind === kind ? (visit.minutes ?? 0) : 0);
	const used = (kind?: 'day' | 'night') => visits.reduce((sum, visit) => sum + minutesFor(visit, kind), 0);
	const buckets = $derived.by<Bucket[]>(() => {
		if (isBirth) return [{ label: 'Postpartum hours', bought: Number(walk.rates.included) || 12, usedMinutes: used() }];
		const day = Number(walk.dayHours) + (isRaised ? Number(walk.addDay) : 0);
		const night = Number(walk.nightHours) + (isRaised ? Number(walk.addNight) : 0);
		return walk.hasNight
			? [{ label: 'Day hours', bought: day, usedMinutes: used('day') }, { label: 'Night hours', bought: night, usedMinutes: used('night') }]
			: [{ label: 'Hours', bought: day, usedMinutes: used() }];
	});
	const leftOf = (bucket: Bucket | undefined) => (bucket ? Math.max(0, bucket.bought * 60 - bucket.usedMinutes) : 0);
	const hasGap = $derived(visits.some((visit) => visit.minutes === undefined));
	const kindWord = (bucket: Bucket) => {
		if (isBirth || !walk.hasNight) return '';
		return bucket.label.startsWith('Night') ? ' night' : ' day';
	};
	const hoursValue = $derived.by(() => {
		if (hasGap) return '1 Visit with no length';
		const left = buckets.map((bucket) => `${amountOf(leftOf(bucket))}${kindWord(bucket)}`);
		return `${left.join(', ')}${moment === 'ended' ? ' unused' : ' left'}`;
	});
	const leftHours = (bucket: Bucket | undefined) => amountOf(leftOf(bucket));
	const unusedCents = $derived(walk.costOf(leftHours(buckets[0]), leftHours(buckets[1])));

	const price = $derived(walk.hourPriceCents);
	const invoice = (id: string, amountCents: number, raisedOn: string, status: 'open' | 'paid'): Invoice => ({
		id,
		contractId: 'k1',
		status,
		amountCents,
		currency: 'usd',
		createdAt: `${raisedOn}T15:00:00Z`,
		raisedOn,
		dueOn: raisedOn.replace(/\d+$/, (day) => String(Number(day) + 5).padStart(2, '0')),
		...(status === 'paid' && { paidOn: raisedOn, activePaymentKind: 'stripe', activePaymentId: `${id}-p` }),
		reference: `RBC-${id}`,
		billingMode: 'stripe',
		refundedCents: 0,
		refundableCents: status === 'paid' ? amountCents : 0,
		reversible: false,
		daysOverdue: 0,
		paymentProcessing: false
	});
	let isBilled = $state(false);
	const invoices = $derived([
		...(moment === 'ended' ? [invoice('0148', walk.addedCents, '2026-12-23', 'paid')] : (isBilled ? [invoice('0148', walk.addedCents, '2026-12-23', 'open')] : [])),
		invoice('0131', price, '2026-12-03', 'paid')
	]);
	const billedCents = $derived(invoices.reduce((sum, each) => sum + each.amountCents, 0));
	const totalCents = $derived(price + (isRaised ? walk.addedCents : 0));

	const invoicesValue = $derived.by(() => {
		if (isUnsigned) return 'None yet';
		if (isBilled) return 'Due Dec 28';
		return moment === 'raised' ? `${money(walk.addedCents)} left to bill` : 'All paid';
	});

	const doulaNames = $derived(isBirth ? ['Priya Raman', 'Lena Vasquez'] : ['Priya Raman', 'Lena Vasquez', 'Imani Brooks']);
	const panels = $derived<Panel[]>([
		{
			id: 'care',
			heading: 'Care',
			status: moment === 'ended' ? 'Care ended Jan 15' : (isUnsigned ? 'Pregnant' : 'Postpartum'),
			gist: isUnsigned ? undefined : { text: hoursValue, tone: hasGap ? 'attention' : undefined },
			rows: [
				{ name: 'Visits', icon: 'calendar-blank', href: '#visits', value: moment === 'ended' ? '10 Visits' : (isUnsigned ? 'None yet' : 'Mon, Dec 28, 10:00pm') },
				...(isUnsigned ? [] : [{ name: 'Hours', icon: 'clock', value: hoursValue, href: '#hours', tone: hasGap ? 'attention' : undefined } satisfies PanelRow]),
				{ name: 'Care Plan', icon: 'clipboard-text', href: '#care-plan', value: isUnsigned ? 'Not started' : 'Updated Dec 19' }
			]
		},
		{
			id: 'billing',
			heading: 'Billing',
			gist: { text: isUnsigned ? 'Contract not sent' : 'Nothing owed' },
			rows: isBirth
				? [
						{ name: 'Contract', icon: 'signature', value: 'Signed Jul 8' },
						{ name: 'Invoices', icon: 'receipt', value: 'All paid' }
					]
				: [
						{ name: 'Contract', icon: 'signature', value: isUnsigned ? 'Draft' : (isRaised ? 'Price changed Dec 23' : 'Signed Dec 2'), href: '#contract' },
						{ name: 'Invoices', icon: 'receipt', value: invoicesValue, href: '#invoices' }
					]
		},
		{
			id: 'doulas',
			heading: 'Doulas',
			gist: { text: `${doulaNames.length} Doulas` },
			rows: doulaNames.map((doula) => ({ name: doula, avatar: { personId: doula } }))
		}
	]);

	async function create() {
		isBilled = true;
	}
	async function nothing() {}
</script>

{#snippet lead()}<Avatar size="xl" personId={name} />{/snippet}
{#snippet underTitle()}<Text text={isBirth ? 'Birth, baby born Nov 30' : (isUnsigned ? 'Postpartum, due Dec 5' : (moment === 'ended' ? 'Postpartum, care ended Jan 15' : 'Postpartum, baby born Dec 5'))} tone="variant" />{/snippet}

{#snippet contract()}
	<ContractPane {walk} phase={isUnsigned ? (moment as 'form' | 'draft') : (isRaised ? 'raised' : 'signed')} onSave={onNext} />
{/snippet}

{#snippet hours()}
	<HoursPane
		{walk}
		canAdd={!isBirth}
		{visits}
		{buckets}
		boughtWord={isBirth ? 'included' : 'bought'}
		hasKinds={!isBirth && walk.hasNight}
		opensAdding={moment === 'adding'}
		unusedCents={moment === 'ended' ? unusedCents : undefined}
	/>
{/snippet}

{#snippet invoicesPane()}
	<InvoiceSection
		{invoices}
		contractStatus="signed"
		billingMode="stripe"
		clientsCanPay
		isOwner
		isOwnerOrAdmin
		billing={{ priceCents: totalCents, billedCents, unbilledCents: totalCents - billedCents }}
		owed={{ owedCents: isBilled ? walk.addedCents : 0, overdueCents: 0, openCount: isBilled ? 1 : 0, overdueCount: 0 }}
		practiceTimezone="America/New_York"
		paymentTermsDays={5}
		engagementKind="postpartum"
		clientName="Camille Boyd"
		paymentsSettingsHref="#/payments"
		onCreate={create}
		onRecordPayment={nothing}
		onVoidInvoice={nothing}
		onWriteOffInvoice={nothing}
		onReversePayment={nothing}
		onRefundPayment={nothing}
	/>
{/snippet}

<RecordDetail
	title={name}
	{lead}
	{underTitle}
	sections={[
		...(isBirth ? [] : [{ heading: 'Contract', content: contract }]),
		...(isUnsigned ? [] : [{ heading: 'Hours', content: hours, width: 'entries' as const, capsCards: true }]),
		...(isBirth || isUnsigned ? [] : [{ heading: 'Invoices', content: invoicesPane }])
	]}
	recordPage={{ picked, panels, backLabel: name, pendingPanels: 3, pendingHome: [], onPick: (id) => {
		if (id === undefined || ['contract', 'hours', 'invoices'].includes(id)) picked = id;
	} }}
/>
