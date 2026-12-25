<script lang="ts">
	/*
	 * The Practice's whole activity (#2006), reached from Settings (#3612),
	 * drawn as the founder picked on #3616 (#3624): one list in order, every
	 * entry the same size, under its days, narrowed by kinds and by who did
	 * it, as boxes (ADR-0089). The narrowing is in the address, so Back and a
	 * shared link keep it, and the BFF narrows (#3623).
	 *
	 * A Client's "All activity" lands here narrowed to her (`?client=`), her
	 * name a box that lifts it.
	 *
	 * What it read is held (ADR-0078), pages loaded included, so a return
	 * draws at once. A new narrowing keeps the rows drawn until its own land,
	 * so nothing moves when a box is pressed.
	 */
	import { connectionOr } from '#lib/formErrors.js';
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		ACTIVITY_GROUPS,
		activityKindsOf,
		CLIENTS_ACTED,
		entryView,
		loadActivityPage,
		narrowingQuery,
		type ActivityNarrowing
	} from '#lib/activityEntry.js';
	import type { ActivityEntry } from '#lib/activityLedger.js';
	import { severalOf, toggled } from '#lib/severalOf.js';
	import { formatActivityDay } from '#lib/dates.js';
	import { practiceTimeZone, practiceZoneNote } from '#lib/practiceZone.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { hasOtherStaff, isOwnerOrAdmin } from '#lib/roles.js';
	import { loadStaff, type StaffSummary } from '#lib/staff.js';
	import type { CursorPage } from '#lib/paginatedList.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
	import ChoiceFilter from '#lib/components/molecules/ChoiceFilter.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import { showAllLabel } from '#lib/emptyFilter.js';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';

	interface Session {
		staffId: string;
		roles: string[];
		hasOtherStaff?: boolean;
	}

	const session = $derived((page.data as { session: Session }).session);
	const practiceId = $derived(page.params.practiceId!);
	const basePath = $derived(`/practices/${practiceId}/activity`);
	const zone = $derived(practiceTimeZone());
	const isSolo = $derived(!hasOtherStaff(session));
	const canPickPerson = $derived(!isSolo && isOwnerOrAdmin(session));

	function narrowingOf(search: { get(name: string): string | null }): ActivityNarrowing {
		return {
			kind: activityKindsOf(search.get('kind')).join(','),
			person: search.get('person') ?? '',
			client: search.get('client') ?? ''
		};
	}

	const narrowing = $derived(narrowingOf(page.url.searchParams));
	const kinds = $derived(
		ACTIVITY_GROUPS.filter((group) => !(isSolo && group.kind === 'doulas') && (group.kind !== 'practice' || isOwnerOrAdmin(session)))
	);

	const read = new PageRead<CursorPage<ActivityEntry>>({ hold: 'activity', holdSearch: ['kind', 'person', 'client'] });
	let shown = $state.raw<CursorPage<ActivityEntry>>();
	$effect(() => {
		if (read.value) shown = read.value;
	});

	$effect(() => {
		const current = narrowing;
		untrack(() => {
			void read.load(() => loadActivityPage(apiFetchWithSession, practiceId, current), "We couldn't load the activity.");
		});
	});

	let isLoadingMore = $state(false);
	let loadMoreError = $state('');
	async function loadMore() {
		const current = read.value;
		if (!current?.nextCursor) return;
		isLoadingMore = true;
		loadMoreError = '';
		try {
			const next = await loadActivityPage(apiFetchWithSession, practiceId, narrowing, current.nextCursor);
			read.set({ items: [...current.items, ...next.items], hasMore: next.hasMore, nextCursor: next.nextCursor });
		} catch (error) {
			loadMoreError = connectionOr(error, "We couldn't load more activity.");
		} finally {
			isLoadingMore = false;
		}
	}

	let people = $state.raw<StaffSummary[]>([]);
	let arePeopleLanded = $state(false);
	async function loadPeople() {
		try {
			const roster = await loadStaff(apiFetchWithSession, practiceId);
			people = roster.members.toSorted((a, b) => a.name.localeCompare(b.name));
		} catch {
			people = [];
		}
		arePeopleLanded = true;
	}
	$effect(() => {
		if (canPickPerson) untrack(() => void loadPeople());
	});
	const whoChoices = $derived([
		...people.map((person) => ({ value: person.staffId, label: person.staffId === session.staffId ? 'You' : person.name })),
		{ value: CLIENTS_ACTED, label: 'Clients' }
	]);
	const kindsOn = $derived(severalOf(narrowing.kind ?? ''));

	function hrefOf(change: ActivityNarrowing): string {
		return `${basePath}${narrowingQuery({ ...narrowing, ...change })}`;
	}

	function show(href: string, event?: Event) {
		event?.preventDefault();
		void goto(href, { reset: false });
	}

	const clientName = $derived.by(() => {
		if (!narrowing.client) return '';
		const entry = shown?.items.find((item) => item.subjectKind !== 'membership' && item.subjectName);
		return entry?.subjectName ?? 'One Client';
	});

	const days = $derived.by(() => {
		const grouped: { day: string; entries: ActivityEntry[] }[] = [];
		const entries = shown?.items ?? [];
		for (const entry of entries) {
			const spoken = formatActivityDay(entry.createdAt, zone);
			const day = `${spoken.charAt(0).toUpperCase()}${spoken.slice(1)}`;
			const last = grouped.at(-1);
			if (last?.day === day) last.entries.push(entry);
			else grouped.push({ day, entries: [entry] });
		}
		return grouped;
	});

	const zoneNote = $derived(practiceZoneNote((shown?.items.length ?? 0) > 0));
	const isNarrowed = $derived(Boolean(narrowing.kind || narrowing.person || narrowing.client));
	const frame = $derived(shown ? { status: 'loaded' as const } : read.frame('Loading activity'));
</script>

{#snippet content()}
	<stack-l space="var(--space-related)">
		<FilterRow
			action={basePath}
			label="Which activity"
			status={zoneNote}
		>
			{#each kinds as group (group.kind)}
				{@const href = hrefOf({ kind: toggled(kindsOn, group.kind).join(',') })}
				<Link {href} label={group.label} variant="box" pressed={kindsOn.includes(group.kind)} onClick={(event) => show(href, event)} />
			{/each}
			{#if narrowing.client}
				<Link
					href={hrefOf({ client: '' })}
					label={clientName}
					variant="box"
					pressed
					onClick={(event) => show(hrefOf({ client: '' }), event)}
				/>
			{/if}
		</FilterRow>
		{#if canPickPerson}
			<div class="people" role="group" aria-label="Done by">
				<ChoiceFilter
					name="person"
					label="Done by"
					choices={whoChoices}
					chosen={severalOf(narrowing.person ?? '')}
					everyLabel="Anyone"
					severalLabel={(count) => `${count} people`}
					isAwaited={!arePeopleLanded}
					hrefOf={(ids) => hrefOf({ person: ids.join(',') })}
					onChoose={(ids) => show(hrefOf({ person: ids.join(',') }))}
				/>
			</div>
		{/if}
		{#if read.state.status === 'failed' && shown}
			<Notice variant="error" message={read.state.message} />
		{/if}
		{#if (shown?.items.length ?? 0) === 0}
			<EmptyState
				message={isNarrowed ? 'No matches' : 'Nothing has happened yet.'}
				action={isNarrowed ? { label: showAllLabel('Activity'), href: hrefOf({ kind: '', person: '', client: '' }) } : undefined}
			/>
		{:else}
			<div class="days">
				{#each days as group (group.day)}
					<section>
						<Heading level={2} variant="card" text={group.day} />
						<ActivityEntries
							entries={group.entries.map((entry) =>
								entryView(entry, {
									here: { practiceId },
									zone,
									viewerId: session.staffId,
									subjectOf: (item) => (narrowing.client ? undefined : item.subjectName || undefined),
									isClockOnly: true
								})
							)}
						/>
					</section>
				{/each}
			</div>
			{#if loadMoreError}
				<Notice variant="error" message={loadMoreError} />
			{/if}
			{#if shown?.hasMore}
				<div>
					<Button label={loadMoreError ? 'Try again' : 'Load more'} variant="secondary" loading={isLoadingMore} onClick={loadMore} />
				</div>
			{/if}
		{/if}
	</stack-l>
{/snippet}

<ListPage title="Activity" {content} read={frame} />

<style>
	@layer components {
		.people {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2);
		}

		.days {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(calc(48 * var(--digit-width)), 100%), 1fr));
			gap: var(--space-8) var(--space-10);
			align-items: start;
			margin-block-start: var(--space-5);
		}

		section {
			display: grid;
			gap: var(--space-4);
		}
	}
</style>
