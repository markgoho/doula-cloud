<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	interface Properties {
		isLoading?: boolean;
		isFailed?: boolean;
		isSectionList?: boolean;
		/**
		The open page's own skeleton, through `pendingSections` and `pendingSummary` (#3615).
		*/
		isShaped?: boolean;
		isRecordPage?: boolean;
		pickedSection?: string;
	}

	/*
	 * The record before it loads (#2248): its title is the Client's name,
	 * the data itself, so a heading-shaped bar holds its line, and its
	 * summary's rows hold the card's height (#2251).
	 */
	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Record detail, loading', props: { isLoading: true } },
		{ name: 'Record detail, open page, loading in its own shape', props: { isLoading: true, isShaped: true } },
		{ name: 'Record detail, failed, with a way to try again', props: { isFailed: true } },
		{ name: 'Record detail, section list', props: { isSectionList: true } },
		{
			name: 'Record detail, section list, one section picked',
			props: { isSectionList: true, pickedSection: 'contract' }
		},
		{ name: 'Record detail, section list, loading', props: { isSectionList: true, isLoading: true } },
		{ name: 'Record detail, one page with its panels', props: { isRecordPage: true } },
		{ name: 'Record detail, one page, a pane picked', props: { isRecordPage: true, pickedSection: 'contract' } },
		{ name: 'Record detail, one page, loading', props: { isRecordPage: true, isLoading: true } }
	];
</script>

<script lang="ts">
	import type { PageReadState } from '#lib/pageRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import type { Panel } from '#lib/components/molecules/RecordPanels.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import DataTable, { type DataTableColumns } from '#lib/components/organisms/DataTable.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';

	interface Visit {
		date: string;
		doula: string;
		kind: string;
	}

	const visitColumns: DataTableColumns<Visit> = [
		{ label: 'Date', accessor: (visit: Visit) => visit.date },
		{ label: 'Doula', accessor: (visit: Visit) => visit.doula },
		{ label: 'Kind', accessor: (visit: Visit) => visit.kind }
	];

	/*
	 * The longest realistic value, not a representative one (ADR-0025): the
	 * title is a Client's full legal name, the doulas are named in full, and
	 * the summary carries a four-figure package -- what a Practice's own
	 * record actually holds.
	 */
	const visits: Visit[] = [
		{
			date: 'Feb 18, 2027',
			doula: 'Persephone Adeyemi-Wollstonecraft',
			kind: 'Prenatal visit at home'
		},
		{
			date: 'Mar 4, 2027',
			doula: 'Renata Chiamaka Okonkwo-Adeyemi',
			kind: 'Prenatal visit at home'
		},
		{ date: 'Mar 21, 2027', doula: 'Unassigned', kind: 'Postpartum visit at home' }
	];

	const summaryItems = [
		{ label: 'Due date', value: 'Apr 2, 2027' },
		{ label: 'Lead doula', value: 'Persephone Adeyemi-Wollstonecraft' },
		{ label: 'Package', value: 'Full birth support, $4,250.00' }
	];

	const noop = () => {};

	let { isLoading = false, isFailed = false, isSectionList = false, isRecordPage = false, isShaped = false, pickedSection }: Properties = $props();

	const read = $derived.by((): PageReadState | undefined => {
		if (isFailed) return { status: 'failed', message: 'We could not load this Client\'s record.' };
		if (isLoading) return { status: 'loading', label: 'Loading the Client' };
		return undefined;
	});

	const panels = $derived<Panel[]>([
		{
			id: 'care',
			heading: 'Care',
			status: 'Active',
			act: panelAct,
			gist: { text: 'Visit Fri Mar 4' },
			rows: [
				{ name: 'Visits', icon: 'calendar-blank', href: '#visits', value: 'Fri Mar 4' },
				{ name: 'Birth Plan', icon: 'clipboard-text', href: '#birth-plan' }
			]
		},
		{
			id: 'billing',
			heading: 'Billing',
			gist: { text: '$4,250.00 overdue', tone: 'overdue' },
			rows: [
				{ name: 'Contract', icon: 'signature', href: '#contract', value: 'Draft', tone: 'attention' },
				{ name: 'Invoices', icon: 'receipt', href: '#invoices', value: '$4,250.00 overdue', tone: 'overdue' }
			]
		},
		{
			id: 'doulas',
			heading: 'Doulas',
			act: panelAct,
			gist: { text: 'Persephone Adeyemi-Wollstonecraft' },
			rows: [{ name: 'Persephone Adeyemi-Wollstonecraft', avatar: { personId: 'persephone' } }]
		}
	]);
	const sectionIds = ['visits', 'birth-plan', 'contract', 'invoices'];
	const idFromHash = () => sectionIds.find((id) => id === location.hash.slice(1)) ?? pickedSection;
	let picked = $state(idFromHash());
</script>

<svelte:window onhashchange={() => (picked = idFromHash())} />

{#snippet recordLead()}
	<Avatar size="xl" personId="anne" />
{/snippet}

{#snippet recordUnderTitle()}
	<span>37 weeks, due Mar 4</span>
{/snippet}

{#snippet panelAct()}
	<Button label="Change" variant="secondary" size="sm" />
{/snippet}


{#snippet summary()}
	<SummaryList rows={summaryItems} isBordered />
{/snippet}

{#snippet statusLine()}
	<Text text="Care Active · Due Apr 2, 2027, 31 weeks · Doula Persephone Adeyemi-Wollstonecraft" step="body-sm" />
{/snippet}

{#snippet underTitle()}
	<Link href="#visits" label="Anne-Marie's Client record" />
{/snippet}

{#snippet actions()}
	<Badge label="Engagement active since Jan 12, 2027" variant="success" />
	<Button label="Message" variant="secondary" size="sm" onClick={noop} />
	<Button label="Send this Invoice to the Client" size="sm" onClick={noop} />
{/snippet}

{#snippet visitsSection()}
	<DataTable columns={visitColumns} rows={visits} emptyMessage="No Visits booked yet." />
{/snippet}

{#snippet birthPlanSection()}
	<SummaryList
		rows={[
			{
				label: 'Pain relief',
				value: 'Wants to try without an epidural, and to be asked rather than offered'
			},
			{ label: 'Support people', value: 'My partner and my mother, for the whole labor' }
		]}
	/>
{/snippet}

{#snippet contractSection()}
	<stack-l space="var(--space-3)">
		<Text
			text="Signed Jan 12, 2027 by Anne-Marie Ochieng-Whitfield."
			step="body-sm"
			tone="variant"
		/>
		<cluster-l space="var(--space-3)">
			<Button label="View contract" variant="secondary" size="sm" onClick={noop} />
		</cluster-l>
	</stack-l>
{/snippet}

{#snippet invoicesAside()}
	<Link href="#invoices" label="All Invoices" />
{/snippet}

{#snippet shapedSummary()}
	<Skeleton variant="text" lines={1} />
{/snippet}

{#snippet shapedSections()}
	<Skeleton variant="text" lines={4} />
{/snippet}

{#snippet invoicesSection()}
	<!-- An empty section keeps its heading and places its own EmptyState
	     (#2015). -->
	<EmptyState message="No Invoices yet." />
{/snippet}

<!--
	A second instance would put a second <h1> on one demo page.
-->
<RecordDetail
	title={isLoading ? '' : 'Anne-Marie Ochieng-Whitfield'}
	{read}
	onRetry={isFailed ? noop : undefined}
	lead={isRecordPage ? recordLead : undefined}
	underTitle={isRecordPage ? recordUnderTitle : underTitle}
	pendingUnderTitle="Given's Client record"
	{summary}
	summaryRows={summaryItems}
	statusLine={isRecordPage ? undefined : statusLine}
	pendingFacts={[
		{ label: 'Care', words: 'Active' },
		{ label: 'Pregnancy', words: '37 weeks    Due Dec 5', isWide: true, hasTrack: true },
		{ label: 'Doulas', words: 'Given Family, Given Family', isGrowing: true }
	]}
	{actions}
	pendingSummary={isShaped ? shapedSummary : undefined}
	pendingSections={isShaped ? shapedSections : undefined}
	sectionList={isSectionList
		? {
				picked,
				first: 'visits',
				backLabel: 'Anne-Marie Ochieng-Whitfield',
				pendingLines: 4
			}
		: undefined}
	recordPage={isRecordPage
		? { picked, panels, backLabel: 'Anne-Marie Ochieng-Whitfield', pendingPanels: 3, pendingHome: ['Visits', 'Invoices'] }
		: undefined}
	sections={[
		{
			heading: 'Visits',
			isHome: true,
			content: visitsSection,
			icon: 'calendar-blank',
			state: { words: 'Visit Fri Mar 4, 11:00am' }
		},
		{
			heading: 'Birth plan',
			content: birthPlanSection,
			icon: 'clipboard-text',
			state: { words: '2 of 6 answered' }
		},
		{
			heading: 'Contract',
			content: contractSection,
			icon: 'signature',
			state: { words: 'Draft, not sent', tone: 'warning' }
		},
		{
			heading: 'Invoices',
			isHome: true,
			content: invoicesSection,
			aside: invoicesAside,
			icon: 'receipt',
			state: { words: '$4,250.00 overdue since Nov 1', tone: 'error' }
		}
	]}
/>
