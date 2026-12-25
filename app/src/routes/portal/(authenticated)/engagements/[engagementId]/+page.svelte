<script lang="ts">
	/*
	 * The portal hub -- "Your care" (#2007, #3513). Her care, in the order
	 * she needs it: what waits on her, the next visit, every Doula on her
	 * care and how to reach them (#3932), and then the rest. Each is a name, a status or a value, never a
	 * sentence. No care phase, at any width: #293 found none true after a
	 * loss, so the BFF sends none and this page draws no due date or week
	 * count of its own. Ended care is the exception (#2217): "Care ended" is
	 * true for every Client (ADR-0015).
	 *
	 * The message thread has its own route (#452). Push registration lives in
	 * `portal/(authenticated)/+layout.svelte`, so a Client who lands straight
	 * on her Contract is still registered for #61's alerts.
	 */
	import { orReload } from '#lib/readWords.js';
	import { onMount, tick, untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { PortalDetail } from '#lib/bff.generated.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { PORTAL_ENGAGEMENT_DEPENDENCY, isEngagementReadNew } from '#lib/portalEngagementRead.js';
	import { PaginatedList, type CursorPage } from '#lib/paginatedList.svelte.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import { isRefusedRead } from '#lib/heldReads.svelte.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { connectionOr, SERVICE_PROBLEM, refusalError } from '#lib/formErrors.js';
	import {
		activityIcon,
		clientActivityText,
		loadPortalActivityPage,
		type ActivityEntry
	} from '#lib/activityLedger.js';
	import { pickDoula } from '#lib/doulaPick.js';
	import DoulaPickCard from '#lib/components/organisms/DoulaPickCard.svelte';
	import { rememberDoulaColors } from '#lib/personHue.js';
	import { rememberPortalPictures } from '#lib/personPictures.svelte.js';
	import { loadPortalVisitsPage, portalZoneNote, type PortalVisit } from '#lib/portalVisits.js';
	import { engagementLabel } from '#lib/clientRegister.js';
	import { historyEntries } from '#lib/historyEntries.js';
	import { loadPortalHours, type PortalHours } from '#lib/hours.js';
	import { careTitle } from '#lib/sharedCare.js';
	import { dayIn, readerTimeZone } from '#lib/zonedTime.js';
	import {
		HOURS_HEADING,
		NEEDS_HEADING,
		NEXT_VISIT_HEADING,
		PAST_VISITS_HEADING,
		SHARED_HOURS_HEADING,
		VISITS_HEADING,
		careEndedLabel,
		careFacts,
		contactOf,
		doulasHeading,
		lastSaid,
		nextVisit,
		visitRows,
		visitWhen,
		whatNeedsYou,
		withUsedAsPast
	} from '#lib/yourCare.js';
	import {
		RequestMovedOn,
		askedWhen,
		cancelVisitRequest,
		loadVisitRequest,
		type VisitRequest,
		type VisitRequestState
	} from '#lib/visitRequest.js';
	import { addPortalItem, changePortalItem, loadVisitList, portalItems, removePortalItem, type PortalVisitList } from '#lib/visitList.js';
	import VisitList from '#lib/components/organisms/VisitList.svelte';
	import VisitRequestDrawer from '#lib/components/organisms/VisitRequestDrawer.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import HourCards from '#lib/components/molecules/HourCards.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import UrgentCall from '#lib/components/molecules/UrgentCall.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	type Detail = PortalDetail;
	const READ_DETAIL = 'GET /api/portal/engagements/{engagementId}' as const;

	// Her care as the page draws it, loaded once the lists below have
	// answered too (#2218).
	type ListRead<Item> = { page: CursorPage<Item> } | { error: string };
	type HubRead = {
		detail: Detail;
		activity?: ListRead<ActivityEntry>;
		visits: ListRead<PortalVisit>;
		visitRequest?: { state: VisitRequestState } | { error: string };
		visitList?: PortalVisitList | { error: string };
		hours: PortalHours | { error: string };
	};
	const care = new PageRead<HubRead>({ hold: 'portal-hub', holdSearch: [] });
	const detail = $derived(care.value?.detail);

	/*
	 * Set for a person the Client shares this care with (#4243, ADR-0083):
	 * the visits, the Doulas and the birth plan, and none of the Client's own acts.
	 */
	const access = $derived((page.data as Partial<Detail>).supportAccess);
	const title = $derived(careTitle(page.data as Partial<Detail>));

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
		failureMessage: "We couldn't load more activity."
	});
	let activityError = $state('');

	// #478: her own Visits, scheduled and past, in one cursor-paginated
	// stream ordered furthest-future first; `nextVisit` and `otherVisits`
	// turn the scheduled half around for display.
	const visits = new PaginatedList<PortalVisit>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadPortalVisitsPage(apiFetchWithSession, page.params.engagementId!, cursor),
		failureMessage: "We couldn't load more visits."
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
			return { page: await read(apiFetchWithSession) };
		} catch (error_) {
			if (isRefusedRead(error_)) throw error_;
			return { error: error_ instanceof Error ? error_.message : failure };
		}
	}

	async function orItsError<Read>(read: () => Promise<Read>, failure: string): Promise<Read | { error: string }> {
		try {
			return await read();
		} catch (error_) {
			if (isRefusedRead(error_)) throw error_;
			return { error: error_ instanceof Error ? error_.message : failure };
		}
	}

	const readVisitRequest = (engagementId: string): Promise<NonNullable<HubRead['visitRequest']>> =>
		orItsError(
			async () => ({ state: await loadVisitRequest(apiFetchWithSession, engagementId) }),
			"We couldn't load your visit request."
		);

	const readVisitList = (engagementId: string): Promise<NonNullable<HubRead['visitList']>> =>
		orItsError(() => loadVisitList(apiFetchWithSession, engagementId), "We couldn't load your list.");

	const readHours = (engagementId: string): Promise<HubRead['hours']> =>
		orItsError(() => loadPortalHours(apiFetchWithSession, engagementId), "We couldn't load the hours.");

	/*
	 * Read here rather than by invalidating the layout: a link pressed while
	 * a layout read runs waits for it. The layout reads again only when
	 * something the other pages take from it has changed, or the service
	 * refused, which is the layout's to say.
	 */
	const FROM_LAYOUT = ['practiceName', 'practiceTimezone', 'clientName', 'offersBirthPlan', 'urgentCallPhone', 'urgentCallLine'] as const;

	async function readDetail(engagementId: string): Promise<Detail> {
		if (isEngagementReadNew()) return { ...(page.data as Detail) };
		try {
			const response = await apiFetchWithSession(...routeRequest(READ_DETAIL, { engagementId }));
			if (!response.ok) throw await refusalError(response);
			const fresh = await readRoute(READ_DETAIL, response);
			const held = page.data as Detail;
			const isAccessNew = fresh.supportAccess?.seesMessages !== held.supportAccess?.seesMessages;
			if (isAccessNew || FROM_LAYOUT.some((field) => fresh[field] !== held[field])) void invalidate(PORTAL_ENGAGEMENT_DEPENDENCY);
			return fresh;
		} catch (error_) {
			if (isRefusedRead(error_)) void invalidate(PORTAL_ENGAGEMENT_DEPENDENCY);
			throw error_;
		}
	}

	// A save writes the request back into the same read (`care.set`); the lists keep what they loaded, so they reset only for a read that brought new ones.
	let seen: { activity?: ListRead<ActivityEntry>; visits: ListRead<PortalVisit> } | undefined;

	$effect.pre(() => {
		const read = care.value;
		if (read === undefined) return;
		untrack(() => {
			if (seen?.visits === read.visits && seen.activity === read.activity) return;
			seen = { activity: read.activity, visits: read.visits };
			if (read.activity && 'page' in read.activity) activity.reset(read.activity.page);
			activityError = read.activity && 'error' in read.activity ? read.activity.error : '';
			if ('page' in read.visits) visits.reset(read.visits.page);
			visitsError = 'error' in read.visits ? read.visits.error : '';
		});
	});

	onMount(async () => {
		const engagementId = page.params.engagementId!;

		const isOwnCare = access === undefined;

		// A refreshed read that never answered is the service's problem,
		// said as such, rather than a Skeleton that stands for good.
		await care.load(async () => {
			const [detailRead, activityRead, visitsRead, requestRead, listRead, hoursRead] = await Promise.all([
				readDetail(engagementId),
				isOwnCare
					? readList((fetcher) => loadPortalActivityPage(fetcher, engagementId, ''), "We couldn't load the activity.")
					: undefined,
				readList((fetcher) => loadPortalVisitsPage(fetcher, engagementId, ''), "We couldn't load the visits."),
				isOwnCare ? readVisitRequest(engagementId) : undefined,
				isOwnCare ? readVisitList(engagementId) : undefined,
				readHours(engagementId)
			]);
			rememberDoulas(engagementId, detailRead);
			return { detail: detailRead, activity: activityRead, visits: visitsRead, visitRequest: requestRead, visitList: listRead, hours: hoursRead };
		}, (error) => connectionOr(error, SERVICE_PROBLEM));
	});

	const zone = $derived(page.data.practiceTimezone as string);
	const hoursRead = $derived(care.value?.hours);
	const hoursError = $derived(hoursRead && 'error' in hoursRead ? hoursRead.error : '');
	const hours = $derived(hoursRead && 'balances' in hoursRead && hoursRead.balances.length > 0 ? hoursRead : undefined);
	const usedVisits = $derived(hours?.visits ?? []);
	const knownVisits = $derived(withUsedAsPast(visits.items, usedVisits));
	const next = $derived(nextVisit(knownVisits));
	const later = $derived(visitRows(knownVisits, usedVisits, visits.hasMore, zone));
	const contact = $derived(contactOf(next, detail?.lastMessage, page.data.practiceName ?? '', zone, new Date(), access?.id));
	const doulas = $derived(detail?.doulas ?? []);

	function rememberDoulas(engagementId: string, { lastMessage, doulas: onCare, doulaPick }: Detail) {
		const named = [
			...(lastMessage ? [{ name: lastMessage.senderName, picture: lastMessage.senderPicture, color: lastMessage.senderColor }] : []),
			...onCare,
			...(doulaPick?.doulas ?? [])
		];
		rememberPortalPictures(
			engagementId,
			named.map((doula) => doula.picture)
		);
		rememberDoulaColors(named);
	}

	// Read again whether the pick was kept or refused: a refusal means a Doula dropped out or was booked.
	async function makePick(id: string) {
		const engagementId = page.params.engagementId!;
		let refusal: unknown;
		try {
			await pickDoula(apiFetchWithSession, engagementId, id);
		} catch (error_) {
			refusal = error_;
		}
		let fresh: Detail;
		try {
			fresh = await readDetail(engagementId);
		} catch (error_) {
			throw refusal ?? error_;
		}
		rememberDoulas(engagementId, fresh);
		const current = care.value;
		if (current) care.set({ ...current, detail: fresh });
		if (refusal) throw refusal;
	}

	const lastWords = $derived(lastSaid(detail?.lastMessage, zone, new Date(), access?.id));
	const needs = $derived(
		whatNeedsYou(detail?.contract, detail?.openInvoiceCount ?? 0, detail?.totalToPayCents ?? 0)
	);
	const ended = $derived(careEndedLabel(detail?.careEnded ?? false));
	const zoneNote = $derived(
		portalZoneNote(page.data.practiceName ?? '', zone, readerTimeZone(), new Date())
	);

	const visitRequest = $derived(care.value?.visitRequest);
	const askState = $derived(visitRequest && 'state' in visitRequest ? visitRequest.state : undefined);
	const requestError = $derived(visitRequest && 'error' in visitRequest ? visitRequest.error : '');
	const who = $derived({
		name: contact.name,
		firstName: contact.isPerson ? contact.name.split(' ', 1).join('') : contact.name,
		isPerson: contact.isPerson,
		picture: contact.picture
	});
	let isAsking = $state(false);
	let isCanceling = $state(false);
	let cancelError = $state('');
	let said = $state<{ text: string; isFocused: boolean } | undefined>();
	let requestTitle = $state<HTMLElement>();
	let askButton = $state<HTMLElement>();

	function setRequest(state: VisitRequestState) {
		const read = care.value;
		if (read) care.set({ ...read, visitRequest: { state } });
	}

	const visitList = $derived(care.value?.visitList);
	const listError = $derived(visitList && 'error' in visitList ? visitList.error : '');
	const shownList = $derived(
		visitList && 'items' in visitList && (visitList.canAdd || visitList.items.length > 0) ? visitList : undefined
	);

	async function rereadList() {
		const read = await readVisitList(page.params.engagementId!);
		const current = care.value;
		if (current) care.set({ ...current, visitList: read });
	}

	async function saved(request: VisitRequest) {
		const wasChange = Boolean(askState?.request);
		setRequest({ ...askState!, request, canAsk: false });
		said = wasChange ? { text: 'Request saved', isFocused: false } : undefined;
		await tick();
		requestTitle?.focus();
	}

	async function movedOn(message: string) {
		const read = await readVisitRequest(page.params.engagementId!);
		const current = care.value;
		if (current) care.set({ ...current, visitRequest: read });
		said = { text: message, isFocused: true };
	}

	async function cancelRequest() {
		isCanceling = true;
		cancelError = '';
		try {
			await cancelVisitRequest(apiFetchWithSession, page.params.engagementId!);
			setRequest({ ...askState!, request: undefined, canAsk: true });
			said = { text: 'Request canceled', isFocused: false };
			await tick();
			askButton?.querySelector('button')?.focus();
		} catch (error_) {
			if (error_ instanceof RequestMovedOn) await movedOn(error_.message);
			else cancelError = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
		} finally {
			isCanceling = false;
		}
	}

	const routes = $derived.by(() => {
		const engagementId = page.params.engagementId!;
		return {
			birthPlan: resolve('/portal/(authenticated)/engagements/[engagementId]/birth-plan', { engagementId }),
			contract: resolve('/portal/(authenticated)/engagements/[engagementId]/contract', { engagementId }),
			moreHours: resolve('/portal/(authenticated)/engagements/[engagementId]/more-hours', { engagementId }),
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
					isShared: access !== undefined,
					timeZone: zone,
					hrefs: { contract: routes.contract, birthPlan: routes.birthPlan, invoices: routes.invoices }
				})
			: []
	);

	function needHref(kind: 'contract' | 'hours' | 'invoice'): string {
		if (kind === 'contract') return routes.contract;
		if (kind === 'hours') return routes.moreHours;
		return routes.onlyInvoice ?? routes.invoices;
	}
</script>

{#snippet person(name: string, isPerson: boolean, picture?: string)}
	<Avatar personId={isPerson ? name : undefined} pictureOf={picture} size="md" />
{/snippet}

{#snippet nextVisitCard(visit: PortalVisit)}
	{#snippet doula()}
		{@render person(visit.doulaName || page.data.practiceName, Boolean(visit.doulaName), visit.doulaPicture)}
	{/snippet}
	<RecordFacts
		arrangement="card"
		facts={[
			{ label: 'Doula', lead: doula, value: visit.doulaName || page.data.practiceName },
			{ label: 'Visit', icon: 'calendar-blank', value: visitWhen(visit, zone), datetime: dayIn(new Date(visit.scheduledAt), zone) }
		]}
	/>
{/snippet}

{#snippet askedCard(request: VisitRequest)}
	<div class="asked">
		<strong tabindex="-1" bind:this={requestTitle}>You asked for a visit</strong>
		<p class="fact"><Icon name="calendar-blank" size={20} /><span>{askedWhen(request)}</span></p>
		{#if request.note}
			<p class="fact"><Icon name="chat-circle" size={20} /><span>{request.note}</span></p>
		{/if}
		{#if cancelError}
			<Notice variant="error" message={cancelError} />
		{/if}
		<div class="acts">
			<Button label="Change" variant="secondary" onClick={() => (isAsking = true)} />
			<Button label="Cancel the request" variant="text" loading={isCanceling} onClick={cancelRequest} />
		</div>
	</div>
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

			{#if detail.doulaPick && !access}
				<DoulaPickCard pick={detail.doulaPick} onPick={makePick} />
			{/if}

			{#if visitsError || next || askState?.request || askState?.canAsk || requestError || listError || shownList}
				<section>
					<Heading level={2} text={visitsError || next ? NEXT_VISIT_HEADING : VISITS_HEADING} />
					{#if visitsError}
						<Notice variant="error" message={orReload(visitsError)} />
					{:else if next}
						{@render nextVisitCard(next)}
						{#if zoneNote}
							<Text text={zoneNote} tone="muted" />
						{/if}
					{/if}
					{#if listError}
						<Notice variant="error" message={orReload(listError)} />
					{:else if shownList}
						<div class="kept">
							<VisitList
								items={portalItems(shownList)}
								level={3}
								note={next ? 'Questions and topics for this visit' : 'Kept for your next visit'}
								canAdd={shownList.canAdd}
								canChange={!shownList.hasEnded}
								onAdd={async (text) => {
									await addPortalItem(apiFetchWithSession, page.params.engagementId!, text);
									await rereadList();
								}}
								onChange={async (itemId, words) => {
									await changePortalItem(apiFetchWithSession, page.params.engagementId!, itemId, words);
									await rereadList();
								}}
								onRemove={async (itemId) => {
									await removePortalItem(apiFetchWithSession, page.params.engagementId!, itemId);
									await rereadList();
								}}
								onMovedOn={rereadList}
							/>
						</div>
					{/if}
					{#if said}
						<Notice variant="status" message={said.text} isFocusedOnAppear={said.isFocused} />
					{/if}
					{#if requestError}
						<Notice variant="error" message={orReload(requestError)} />
					{:else if askState?.request}
						{@render askedCard(askState.request)}
					{:else if askState?.canAsk}
						<div bind:this={askButton}>
							<Button
								label="Ask for a visit"
								icon="calendar-blank"
								variant={next ? 'secondary' : 'primary'}
								onClick={() => (isAsking = true)}
							/>
						</div>
					{/if}
				</section>
			{/if}

			{#if hoursError || hours}
				<section>
					<Heading level={2} text={access ? SHARED_HOURS_HEADING : HOURS_HEADING} />
					{#if hoursError}
						<Notice variant="error" message={orReload(hoursError)} />
					{/if}
					{#if hours}
						<HourCards balances={hours.balances} boughtWord={access ? 'in all' : 'in your contract'} leftWord={hours.ended ? 'unused' : 'left'} />
					{/if}
				</section>
			{/if}

			<section>
				<Heading level={2} text={doulasHeading(doulas, access)} />
				<div class="contact">
					{#if doulas.length > 0}
						<ul class="doulas">
							{#each doulas as doula, index (index)}
								<li>
									{@render person(doula.name, true, doula.picture)}
									<strong>{doula.name}</strong>
								</li>
							{/each}
						</ul>
						{#if lastWords}
							<div class="said">
								<span class="preview">{lastWords.words}</span>
								<span class="when">{lastWords.when}</span>
							</div>
						{/if}
					{:else}
						<div class="who">
							{@render person(contact.name, contact.isPerson, contact.picture)}
							<div class="said">
								<strong>{contact.name}</strong>
								{#if contact.preview}<span class="preview">{contact.preview}</span>{/if}
								{#if contact.when}<span class="when">{contact.when}</span>{/if}
							</div>
						</div>
					{/if}
					{#if access?.seesMessages ?? true}
						<Link href={routes.messages} label="Send a message" variant="pill" icon="chat-circle" />
					{/if}
					<UrgentCall phone={detail.urgentCallPhone} line={detail.urgentCallLine} />
				</div>
			</section>

			</div>

			<div class="side">
			{#if facts.length > 0}
				<section aria-label={title}>
					<RecordFacts arrangement="card" {facts} />
				</section>
			{/if}

			{#if later.length > 0 || visits.hasMore}
				<section>
					<Heading level={2} text={next ? VISITS_HEADING : PAST_VISITS_HEADING} />
					<ul class="visits">
						{#each later as visit (visit.visitId)}
							<li>
								<Avatar personId={visit.doulaName || undefined} pictureOf={visit.doulaPicture} />
								<span class="visit-when">
									{#if visit.length}<strong>{visit.length}</strong>{/if}
									<span class:quiet={visit.length}>{#if visit.at}<time datetime={visit.at}>{visit.when}</time>{:else}{visit.when}{/if}</span>
									<span class="quiet">{visit.doulaName || 'To be confirmed'}</span>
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
				<Notice variant="error" message={orReload(activityError)} />
			{:else if !access}
				<Details summary="History">
					{#if activity.items.length === 0}
						<EmptyState message="No history yet." />
					{:else}
						<ActivityDays
							timeZone={zone}
							entries={historyEntries(
								activity.items.map((row) => ({
									at: row.createdAt,
									icon: activityIcon(row.action),
									title: clientActivityText(row),
									who: row.actorName
								})),
								zone
							)}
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

			{#if askState}
				<VisitRequestDrawer
					bind:open={isAsking}
					engagementId={page.params.engagementId!}
					request={askState.request}
					askableDays={askState.askableDays}
					{who}
					onSaved={saved}
					onMovedOn={movedOn}
				/>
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

	#3933: a send in Messages clears what the tab held of this page, so with
	no signal after it this page fails. The number is still in the layout's
	read, and stays.

	The Birth plan line follows `offersBirthPlan`, the same one answer the nav
	item reads (#311, #294): where none is offered she meets no mention of it.
-->
{#snippet urgentCallAlone()}
	<UrgentCall phone={page.data.urgentCallPhone} line={page.data.urgentCallLine} />
{/snippet}

<DocumentPage
	isWide
	{title}
	serviceName={label}
	read={care.frame(access ? `Loading ${title}` : 'Loading your care')}
	besideFailure={urgentCallAlone}
	{content}
/>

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

		.kept {
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.asked {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-4);
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			min-inline-size: 0;
			inline-size: 100%;
			box-sizing: border-box;
			overflow-wrap: anywhere;
		}

		.asked > strong:focus-visible {
			outline: none;
		}

		.fact {
			display: flex;
			align-items: flex-start;
			gap: var(--space-3);
			margin: 0;
			min-inline-size: 0;
		}

		.fact {
			max-inline-size: 100%;
		}

		.fact > span {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.fact > :global(svg) {
			flex: none;
			/* tokens:ignore -- centers the 20px icon on the first line of its text. */
			margin-block-start: calc((1lh - 1.25rem) / 2);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3);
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

		.doulas {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.doulas li {
			display: flex;
			align-items: center;
			gap: var(--space-3);
		}

		.doulas strong {
			min-inline-size: 0;
			overflow-wrap: anywhere;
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

		.quiet {
			color: var(--color-on-surface-variant);
		}
	}
</style>
