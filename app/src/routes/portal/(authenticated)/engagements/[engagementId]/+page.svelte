<script lang="ts">
	/*
	 * The portal hub -- "Your care" (#2007, #3513). Her care, in the order
	 * she needs it: what waits on her, the next visit, how to reach her
	 * Doula, and then the rest. Each is a name, a status or a value, never a
	 * sentence. No care phase, at any width: #293 found none true after a
	 * loss, so the BFF sends none and this page draws no due date or week
	 * count of its own. Ended care is the exception (#2217): "Care ended" is
	 * true for every Client (ADR-0015).
	 *
	 * The message thread has its own route (#452). Push registration lives in
	 * `portal/(authenticated)/+layout.svelte`, so a Client who lands straight
	 * on her Contract is still registered for #61's alerts.
	 */
	import { onMount, untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import { PORTAL_ENGAGEMENT_DEPENDENCY, isEngagementReadNew } from '#lib/portalEngagementRead.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import { isRefusedRead } from '#lib/heldReads.svelte.js';
	import { readWithStatus } from '#lib/refusalStatus.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { SERVICE_PROBLEM } from '#lib/formErrors.js';
	import {
		activityIcon,
		clientActivityText,
		loadPortalActivityPage,
		type ActivityEntry
	} from '#lib/activityLedger.js';
	import { loadPortalVisitsPage, portalZoneNote, type PortalVisit } from '#lib/portalVisits.js';
	import { engagementLabel } from '#lib/clientRegister.js';
	import { readerTimeZone } from '#lib/zonedTime.js';
	import {
		MESSAGES_HEADING,
		NEEDS_HEADING,
		NEXT_VISIT_HEADING,
		VISITS_HEADING,
		careEndedLabel,
		careFacts,
		contactOf,
		nextVisit,
		otherVisits,
		visitWhen,
		whatNeedsYou,
		type BirthPlanGlance,
		type ContractGlance,
		type LastMessage
	} from '#lib/yourCare.js';
	import { formatPortalVisit } from '#lib/dates.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ActivityLog from '#lib/components/molecules/ActivityLog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	type Detail = {
		engagementId: string;
		practiceName: string;
		practiceTimezone: string;
		clientName: string;
		/** Who pays for her care today, present only for a Payer an Eligibility
		 * check has confirmed (#3466); nothing else about it crosses. */
		paidBy?: string;
		/** Absent after a loss (#2003, as #293 decided), and on a
		 * postpartum-only Engagement, which never had one (#505). */
		dueDate?: string;
		offersBirthPlan: boolean;
		/** True when she holds another Engagement at this Practice (#2276),
		 * so the line under the heading names which one this is. */
		isOneOfSeveral: boolean;
		/** True once the Engagement is `completed` (#2217): the one fact
		 * about where her care stands that crosses. No other phase does
		 * (#2007). */
		careEnded: boolean;
		/** What she still owes on this care (#983); the Invoices route
		 * holds the rest. */
		totalToPayCents: number;
		/** How many Invoices make that total, and the one's id when there
		 * is exactly one, so the card can link straight to it (#2697). */
		openInvoiceCount: number;
		onlyOpenInvoiceId?: string;
		contract?: ContractGlance;
		birthPlan?: BirthPlanGlance;
		lastMessage?: LastMessage;
	};

	// Her care as the page draws it, loaded once the lists below have
	// answered too (#2218).
	type ListRead<Item> = { page: CursorPage<Item> } | { error: string };
	type HubRead = {
		detail: Detail;
		activity: ListRead<ActivityEntry>;
		visits: ListRead<PortalVisit>;
	};
	const care = new PageRead<HubRead>({ hold: 'portal-hub', holdSearch: [] });
	const detail = $derived(care.value?.detail);

	const label = $derived(
		engagementLabel(
			{ practiceName: page.data.practiceName, createdAt: page.data.createdAt },
			page.data.practiceTimezone
		)
	);

	// #486 AC5: the same record-scoped ledger the staff Engagement page
	// gets, behind a closed disclosure.
	const activity = new PaginatedList<ActivityEntry>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadPortalActivityPage(apiFetchWithSession, page.params.engagementId!, cursor),
		failureMessage: 'Failed to load more activity'
	});
	let activityError = $state('');

	// #478: her own Visits, scheduled and past, in one cursor-paginated
	// stream ordered furthest-future first; `nextVisit` and `otherVisits`
	// turn the scheduled half around for display.
	const visits = new PaginatedList<PortalVisit>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadPortalVisitsPage(apiFetchWithSession, page.params.engagementId!, cursor),
		failureMessage: 'Failed to load more visits'
	});
	let visitsError = $state('');

	/*
	 * All three reads at once: none depends on another's answer, and each
	 * list keeps its own failure. The sections paint only once all three
	 * have answered (#2218). Until her Visits have, the page cannot know
	 * whether anybody is coming, and painting first would leave out the next Visit and
	 * then swap it in with the rows under her.
	 * A list read keeps its own failure unless the service refused it.
	 */
	async function readList<Item>(
		read: (fetcher: Fetcher) => Promise<CursorPage<Item>>,
		failure: string
	): Promise<ListRead<Item>> {
		try {
			return { page: await readWithStatus(apiFetchWithSession, read) };
		} catch (error_) {
			if (isRefusedRead(error_)) throw error_;
			return { error: error_ instanceof Error ? error_.message : failure };
		}
	}

	/*
	 * Read here rather than by invalidating the layout: a link pressed while
	 * a layout read runs waits for it. The layout reads again only when
	 * something the other pages take from it has changed, or the service
	 * refused, which is the layout's to say.
	 */
	const FROM_LAYOUT = ['practiceName', 'practiceTimezone', 'clientName', 'offersBirthPlan'] as const;

	async function readDetail(engagementId: string): Promise<Detail> {
		if (isEngagementReadNew()) return { ...(page.data as Detail) };
		try {
			const fresh = await readWithStatus(apiFetchWithSession, async (fetcher) => {
				const response = await fetcher(`/api/portal/engagements/${engagementId}`);
				if (!response.ok) throw new Error(await apiErrorMessage(response));
				return (await response.json()) as Detail;
			});
			const held = page.data as Detail;
			if (FROM_LAYOUT.some((field) => fresh[field] !== held[field])) void invalidate(PORTAL_ENGAGEMENT_DEPENDENCY);
			return fresh;
		} catch (error_) {
			if (isRefusedRead(error_)) void invalidate(PORTAL_ENGAGEMENT_DEPENDENCY);
			throw error_;
		}
	}

	$effect.pre(() => {
		const read = care.value;
		if (read === undefined) return;
		untrack(() => {
			if ('page' in read.activity) activity.reset(read.activity.page);
			activityError = 'error' in read.activity ? read.activity.error : '';
			if ('page' in read.visits) visits.reset(read.visits.page);
			visitsError = 'error' in read.visits ? read.visits.error : '';
		});
	});

	onMount(async () => {
		const engagementId = page.params.engagementId!;

		// A refreshed read that never answered is the service's problem,
		// said as such, rather than a Skeleton that stands for good.
		await care.load(async () => {
			const [detailRead, activityRead, visitsRead] = await Promise.all([
				readDetail(engagementId),
				readList((fetcher) => loadPortalActivityPage(fetcher, engagementId, ''), 'Failed to load activity'),
				readList((fetcher) => loadPortalVisitsPage(fetcher, engagementId, ''), 'Failed to load visits')
			]);
			return { detail: detailRead, activity: activityRead, visits: visitsRead };
		}, () => SERVICE_PROBLEM);
	});

	const zone = $derived(page.data.practiceTimezone as string);
	const next = $derived(nextVisit(visits.items));
	const later = $derived(otherVisits(visits.items));
	const contact = $derived(contactOf(next, detail?.lastMessage, page.data.practiceName ?? '', zone));
	const needs = $derived(
		whatNeedsYou(detail?.contract, detail?.openInvoiceCount ?? 0, detail?.totalToPayCents ?? 0)
	);
	const ended = $derived(careEndedLabel(detail?.careEnded ?? false));
	const zoneNote = $derived(
		portalZoneNote(page.data.practiceName ?? '', zone, readerTimeZone(), new Date())
	);

	const routes = $derived.by(() => {
		const engagementId = page.params.engagementId!;
		return {
			birthPlan: resolve('/portal/(authenticated)/engagements/[engagementId]/birth-plan', { engagementId }),
			contract: resolve('/portal/(authenticated)/engagements/[engagementId]/contract', { engagementId }),
			messages: resolve('/portal/(authenticated)/engagements/[engagementId]/messages', { engagementId }),
			invoices: resolve('/portal/(authenticated)/engagements/[engagementId]/invoices', { engagementId }),
			onlyInvoice: detail?.onlyOpenInvoiceId
				? resolve('/portal/(authenticated)/engagements/[engagementId]/invoices/[invoiceId]', {
						engagementId,
						invoiceId: detail.onlyOpenInvoiceId
					})
				: undefined
		};
	});

	const facts = $derived(
		detail
			? careFacts({
					contract: detail.contract,
					birthPlan: detail.birthPlan,
					offersBirthPlan: detail.offersBirthPlan,
					totalToPayCents: detail.totalToPayCents,
					paidBy: detail.paidBy,
					timeZone: zone,
					hrefs: { contract: routes.contract, birthPlan: routes.birthPlan, invoices: routes.invoices }
				})
			: []
	);

	function needHref(kind: 'contract' | 'invoice'): string {
		if (kind === 'contract') return routes.contract;
		return routes.onlyInvoice ?? routes.invoices;
	}

	function firstAndLast(name: string): [string, string] {
		const [first = '', last = ''] = name.trim().split(/\s+/, 2);
		return [first, last];
	}
</script>

{#snippet person(name: string, isPerson: boolean)}
	{@const [first, last] = firstAndLast(name)}
	<Avatar firstName={first} lastName={last} personId={isPerson ? name : undefined} size="md" />
{/snippet}

{#snippet nextVisitCard(visit: PortalVisit)}
	{#snippet doula()}
		{@render person(visit.doulaName || page.data.practiceName, Boolean(visit.doulaName))}
	{/snippet}
	<RecordFacts
		arrangement="card"
		facts={[
			{ label: 'Doula', lead: doula, value: visit.doulaName || page.data.practiceName },
			{ label: 'Visit', icon: 'calendar-blank', value: visitWhen(visit.scheduledAt, zone), datetime: visit.scheduledAt.slice(0, 10) }
		]}
	/>
{/snippet}

{#snippet content()}
	{#if detail}
		<div class="hub">
			{#if detail.isOneOfSeveral}
				<Text text={label} tone="variant" />
			{/if}
			{#if ended}
				<Badge label={ended} variant="neutral" />
			{/if}

			<div class="grid">
			<div class="main">
			{#if needs.length > 0}
				<section>
					<Heading level={2} text={NEEDS_HEADING} />
					<StatusCardList>
						{#each needs as need (need.kind)}
							<StatusCard hue="warning" icon={need.icon} status={need.status} title={need.title} figure={need.figure} figureNote={need.figureNote}>
								{#snippet foot()}
									<Link href={needHref(need.kind)} label={need.actionLabel} variant="pill" />
								{/snippet}
							</StatusCard>
						{/each}
					</StatusCardList>
				</section>
			{/if}

			{#if visitsError}
				<section>
					<Heading level={2} text={NEXT_VISIT_HEADING} />
					<Notice variant="error" message={visitsError} />
				</section>
			{:else if next}
				<section>
					<Heading level={2} text={NEXT_VISIT_HEADING} />
					{@render nextVisitCard(next)}
					{#if zoneNote}
						<Text text={zoneNote} tone="muted" />
					{/if}
				</section>
			{/if}

			<section>
				<Heading level={2} text={MESSAGES_HEADING} />
				<div class="contact">
					<div class="who">
						{@render person(contact.name, contact.isPerson)}
						<div class="said">
							<strong>{contact.name}</strong>
							{#if contact.preview}<span class="preview">{contact.preview}</span>{/if}
							{#if contact.when}<span class="when">{contact.when}</span>{/if}
						</div>
					</div>
					<Link href={routes.messages} label="Send a message" variant="pill" icon="chat-circle" />
				</div>
			</section>

			</div>

			<div class="side">
			<section aria-label="Your care">
				<RecordFacts arrangement="card" {facts} />
			</section>

			{#if later.length > 0 || visits.hasMore}
				<section>
					<Heading level={2} text={VISITS_HEADING} />
					<ul class="visits">
						{#each later as visit (visit.visitId)}
							<li>
								<Avatar
									firstName={firstAndLast(visit.doulaName || page.data.practiceName)[0]}
									lastName={firstAndLast(visit.doulaName || page.data.practiceName)[1]}
									personId={visit.doulaName || undefined}
								/>
								<span class="visit-when">
									<time datetime={visit.scheduledAt}>{formatPortalVisit(visit.scheduledAt, visit.hasHappened, zone)}</time>
									<span class="visit-who">{visit.doulaName || 'To be confirmed'}</span>
								</span>
							</li>
						{/each}
					</ul>
					{#if visits.hasMore}
						<Button label="Show more visits" variant="secondary" onClick={() => visits.loadMore()} loading={visits.isLoadingMore} />
					{/if}
					{#if visits.loadMoreError}
						<Notice variant="error" message={visits.loadMoreError} />
					{/if}
				</section>
			{/if}
			</div>
			</div>

			{#if activityError}
				<Notice variant="error" message={activityError} />
			{:else}
				<Details summary="Everything that has happened">
					{#if activity.items.length === 0}
						<EmptyState message="Nothing has happened yet." />
					{:else}
						<ActivityLog
							timeZone={zone}
							lines={activity.items.map((row) => ({
								at: row.createdAt,
								icon: activityIcon(row.action),
								text: clientActivityText(row),
								who: row.actorName
							}))}
							more={{
								hasMore: activity.hasMore,
								isLoading: activity.isLoadingMore,
								error: activity.loadMoreError,
								onLoadMore: () => activity.loadMore()
							}}
						/>
					{/if}
				</Details>
			{/if}
		</div>
	{/if}
{/snippet}

<!--
	#296: the heading is GLOSSARY.md's own Client word for an Engagement, a
	literal that consults nothing, so it is true for every Client, after a
	loss included. #310: `serviceName` is what `PageTitle` folds into
	`<title>`, which SvelteKit's navigation announcer reads aloud, so two
	Engagements at one Practice announce different words.

	The Birth plan line follows `offersBirthPlan`, the same one answer the nav
	item reads (#311, #294): where none is offered she meets no mention of it.
-->
<DocumentPage isWide title="Your care" serviceName={label} read={care.frame('Loading your care')} {content} />

<style>
	@layer components {
		.hub {
			display: flex;
			flex-direction: column;
			gap: var(--space-8);
		}

		section {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
		}

		/* Two columns where the width holds both, one where it does not: the main column wants 24rem and holds the measure at most, the side wants 16rem and holds 22rem, and the row wraps by itself (ADR-0024). */
		.grid {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-start;
			gap: var(--space-8);
		}

		.main,
		.side {
			display: flex;
			flex-direction: column;
			gap: var(--space-8);
			min-inline-size: 0;
		}

		.main {
			/* tokens:ignore -- the main column's own floor before the side wraps under it. */
			flex: 1 1 24rem;
			/* tokens:ignore -- the main column's reading width inside a page the shell already framed. */
			max-inline-size: 34rem;
		}

		.side {
			/* tokens:ignore -- the side's floor, as wide as its longest fact. */
			flex: 1 1 16rem;
			/* tokens:ignore -- the side's cap before it reads as a column. */
			max-inline-size: 22rem;
		}

		.contact {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-4);
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.who {
			display: flex;
			align-items: flex-start;
			gap: var(--space-3);
			min-inline-size: 0;
			inline-size: 100%;
		}

		.said {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			min-inline-size: 0;
			line-height: var(--text-label-leading);
			overflow-wrap: anywhere;
		}

		.preview {
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow: hidden;
			color: var(--color-on-surface-variant);
		}

		.when {
			color: var(--color-on-surface-muted);
		}

		.visits {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.visits li {
			display: flex;
			align-items: center;
			gap: var(--space-3);
		}

		.visit-when {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.visit-who {
			color: var(--color-on-surface-variant);
		}
	}
</style>
