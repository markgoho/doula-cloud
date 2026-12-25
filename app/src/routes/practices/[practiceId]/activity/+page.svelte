<script lang="ts">
	/*
	 * The Practice's whole activity (#2006), reached from Settings (#3612),
	 * drawn as the founder picked on #3616 (#3624): one list in order, every
	 * entry the same size, under its days, narrowed by kind and by person with
	 * the shared filter row. The narrowing is in the address, so Back and a
	 * shared link keep it, and the BFF narrows (#3623).
	 *
	 * A Client's "All activity" lands here narrowed to her (`?client=`), her
	 * name a pill that lifts it.
	 *
	 * What it read is held (ADR-0078), pages loaded included, so a return
	 * draws at once. A new narrowing keeps the rows drawn until its own land,
	 * so nothing moves when a pill is pressed.
	 */
	import { connectionOr } from '#lib/formErrors.js';
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		ACTIVITY_GROUPS,
		entryView,
		loadActivityPage,
		narrowingQuery,
		type ActivityNarrowing
	} from '#lib/activityEntry.js';
	import type { ActivityEntry } from '#lib/activityLedger.js';
	import type { ActivityGroup } from '#lib/bff.generated.js';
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
	import Select from '#lib/components/atoms/Select.svelte';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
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
		const kind = search.get('kind') ?? '';
		return {
			kind: ACTIVITY_GROUPS.some((group) => group.kind === kind) ? (kind as ActivityGroup) : '',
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
			void read.load(() => loadActivityPage(apiFetchWithSession, practiceId, current), 'We could not load the activity.');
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
			loadMoreError = connectionOr(error, 'We could not load more activity.');
		} finally {
			isLoadingMore = false;
		}
	}

	let people = $state.raw<StaffSummary[]>([]);
	async function loadPeople() {
		try {
			const roster = await loadStaff(apiFetchWithSession, practiceId);
			people = roster.members.toSorted((a, b) => a.name.localeCompare(b.name));
		} catch {
			people = [];
		}
	}
	$effect(() => {
		if (canPickPerson) untrack(() => void loadPeople());
	});
	const personOptions = $derived([
		{ value: '', label: 'Anyone' },
		...people.map((person) => ({ value: person.staffId, label: person.name }))
	]);
	let draftPerson = $derived(narrowing.person ?? '');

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

{#snippet picks()}
	{#each kinds as group (group.kind)}
		<Link
			href={hrefOf({ kind: group.kind })}
			label={group.label}
			variant="part"
			current={(narrowing.kind ?? '') === group.kind ? 'true' : false}
			onClick={(event) => show(hrefOf({ kind: group.kind }), event)}
		/>
	{/each}
{/snippet}

{#snippet content()}
	<stack-l space="var(--space-related)">
		<FilterRow
			action={basePath}
			label="Which activity"
			onSubmit={(event) => show(hrefOf({ person: draftPerson }), event)}
			onChangeApply={() => show(hrefOf({ person: draftPerson }))}
			status={zoneNote}
			{picks}
		>
			{#if canPickPerson}
				<Select pill ariaLabel="Done by" name="person" options={personOptions} bind:value={draftPerson} />
			{/if}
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
