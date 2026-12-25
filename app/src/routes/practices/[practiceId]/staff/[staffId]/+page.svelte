<script lang="ts">
	/*
	 * One Staff member's page (#2041): the destination of the roster's one
	 * row action, the name. It holds what the roster row used to hold in
	 * its Actions cell -- two history disclosures, an in-cell Membership
	 * form, a recovery link and two red buttons side by side -- laid out as
	 * a record page instead (`docs/design/govuk-alignment.md`, rule 5,
	 * "Sections of a record page"): the facts as a summary list, one
	 * Change per fact that opens its own question page, the two histories
	 * as sections, and the two acts that end something in a last Access
	 * section, together and apart from everything benign.
	 *
	 * ## Who sees what
	 *
	 * The roster, both histories and every act here are Owner-and-Admin
	 * (`staffauth/mount.go`), except that only an Owner acts on an Owner
	 * (#4250). So an Admin reads an Owner's facts and histories with no
	 * Change but the color's (#4589), no recovery link and no Access section. Adding a Doula to a Client is both roles' act, as it is on
	 * the Engagement (#3764). Drawing, never a gate (roles.ts): the BFF
	 * refuses each act regardless.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		endSessions,
		loadMembershipHistory,
		loadWorkStateHistory,
		removeMember,
		type MembershipChange,
		type StaffSummary,
		type WorkStateChange
	} from '#lib/staff.js';
	import { openOfferLinks } from '#lib/openOffers.js';
	import { hasSecondFactorToRecover } from '#lib/mfaRecovery.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { hasClockTime } from '#lib/dates.js';
	import { practiceTimeZone, practiceZoneNote } from '#lib/practiceZone.js';
	import { membershipChangeSentence } from '#lib/membershipHistory.js';
	import { gotoWithOutcome, takeOutcome } from '#lib/outcome.js';
	import { HUE_NAMES } from '#lib/personHue.js';
	import { workStateName, workStateReportedOn } from '#lib/workStates.js';
	import { employmentTypeLabel, rolesLabel } from '#lib/roles.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import type { ErrorLink } from '#lib/formErrors.js';
	import { historyEntries, type HistoryEvent } from '#lib/historyEntries.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { staffRoute } from './staffRoute.svelte.js';
	import { loadMemberInRoster, rosterHref } from './member.js';
	import { canBeAdded, MemberCareList } from './memberCare.svelte.js';
	import MemberClients from './MemberClients.svelte';

	const route = staffRoute();

	// What the change that led here did, if one did: a roles or an
	// employment type question page. Read once, while the page renders.
	const outcome = takeOutcome(page.url);

	const memberRead = new PageRead<StaffSummary>();
	const member = $derived(memberRead.value);
	const canChange = $derived(route.canChange(member));

	/*
	 * One work state entry as this page reads it: the endpoint's own
	 * fields, plus whether the assertion predates the Membership here. A
	 * contractor doula who recorded a work state at another Practice
	 * carries that row into this one, and the page must not read as though
	 * it was said here (#459) -- so the answer travels with the entry.
	 */
	type WorkStateEntry = WorkStateChange & { beforeJoining: boolean };

	/*
	 * Both histories are read with the page, not behind a disclosure. The
	 * roster deferred them because it was one row per person and would
	 * have grown with every change anybody ever made (#872, #1149); a page
	 * about one person has no such cost, and its sections are the reason
	 * it was opened. Each still pages, through the list's own guards.
	 */
	const workStateHistory = PaginatedList.deferred<WorkStateEntry>({
		loadPage: async (cursor) => {
			const loaded = await loadWorkStateHistory(apiFetchWithSession, route.practiceId, route.staffId, cursor);
			return {
				...loaded,
				items: loaded.items.map((change) => ({
					...change,
					beforeJoining: new Date(change.createdAt) < new Date(loaded.memberSince)
				}))
			};
		},
		failureMessage: "We couldn't load the work state history."
	});

	const membershipHistory = PaginatedList.deferred<MembershipChange>({
		loadPage: (cursor) => loadMembershipHistory(apiFetchWithSession, route.practiceId, route.staffId, cursor),
		failureMessage: "We couldn't load the membership history."
	});

	const zoneNote = $derived(
		practiceZoneNote(membershipHistory.entries?.some((change) => hasClockTime(change.createdAt)) ?? false)
	);

	const clients = new MemberCareList(() => ({
		fetcher: apiFetchWithSession,
		practiceId: route.practiceId,
		staffId: route.staffId,
		timeZone: practiceTimeZone(),
		now: new Date()
	}));

	let isEndSessionsOpen = $state(false);
	let endSessionsError = $state('');
	let isSessionsEnded = $state(false);
	let isRemoveOpen = $state(false);
	let removeError = $state('');
	let removeErrorLinks = $state.raw<readonly ErrorLink[]>([]);

	function openEndSessions() {
		endSessionsError = '';
		isEndSessionsOpen = true;
	}

	function openRemove() {
		removeError = '';
		isRemoveOpen = true;
	}
	let isOnlyOwner = $state(false);
	let isAddOpen = $state(false);
	const isAddOffered = $derived(member !== undefined && canBeAdded(member));

	// #4180: the link is offered only where a code has something to clear.
	// A read that failed offers it too, because the vouch asks again.
	let isRecoveryOffered = $state(false);

	async function readRecovery() {
		if (!canChange || route.isOwnRecord) return;
		try {
			isRecoveryOffered = await hasSecondFactorToRecover(apiFetchWithSession, route.practiceId, route.staffId);
		} catch {
			isRecoveryOffered = true;
		}
	}

	onMount(async () => {
		void clients.list.ask();
		void workStateHistory.ask();
		void membershipHistory.ask();
		await memberRead.load(
			async () => {
				const loaded = await loadMemberInRoster(apiFetchWithSession, route.practiceId, route.staffId);
				isOnlyOwner = loaded.isOnlyOwner;
				return loaded.member;
			},
			"We couldn't load this Staff member."
		);
		await readRecovery();
	});

	// Empty while she loads, which `RecordDetail` draws as a heading-shaped
	// bar; a read that failed still names the page (#2246).
	const name = $derived(member?.name ?? (memberRead.state.status === 'failed' ? 'Staff member' : ''));

	const rolesId = 'staff-roles-label';
	const employmentId = 'staff-employment-label';
	const colorId = 'staff-color-label';

	// Only the person may set a work state, so it has no Change.
	const facts = $derived<RecordFact[]>(
		member
			? [
					{ label: 'Email address', icon: 'envelope-simple', value: member.email },
					{
						label: 'Roles',
						labelId: rolesId,
						icon: 'identification-card',
						value: rolesLabel(member.roles) || 'No roles yet',
						acts: canChange ? changeRoles : undefined
					},
					{
						label: 'Employment type',
						labelId: employmentId,
						icon: 'briefcase',
						value: employmentTypeLabel(member.employmentType),
						acts: canChange ? changeEmployment : undefined
					},
					...(member.roles.includes('doula')
						? [
								{
									label: 'Color',
									labelId: colorId,
									avatar: { name: member.name, personId: member.staffId },
									value: member.color ? HUE_NAMES[member.color] : 'Automatic',
									acts: changeColor
								}
							]
						: []),
					...(member.roles.includes('doula') && !member.hasNpi ? [{ label: 'NPI', icon: 'tag' as const, value: 'No NPI on file' }] : []),
					{
						label: 'Works from',
						icon: 'map-pin',
						value: `${workStateName(member.workState)}, self-reported ${workStateReportedOn(member.workStateReportedAt, practiceTimeZone())}`
					}
				]
			: []
	);

	const activityLines = $derived.by<HistoryEvent[]>(() => {
		const lines = [
			...(workStateHistory.entries ?? []).map((change) => ({
				at: change.createdAt,
				icon: 'clock-counter-clockwise' as const,
				title: workStateWhat(change),
				who: name
			})),
			...(membershipHistory.entries ?? []).map((change) => ({
				at: change.createdAt,
				icon: 'identification-card' as const,
				title: membershipChangeSentence(change),
				who: change.actorName
			}))
		];
		const unfinished = [workStateHistory, membershipHistory].filter((history) => history.hasMore && history.entries?.length);
		const horizon = Math.max(
			...unfinished.map((history) => Math.min(...history.entries!.map((change) => Date.parse(change.createdAt)))),
			-Infinity
		);
		return lines.filter((line) => Date.parse(line.at) >= horizon).toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
	});

	const hasMoreActivity = $derived(workStateHistory.hasMore || membershipHistory.hasMore);
	const isLoadingMoreActivity = $derived(workStateHistory.isLoadingMore || membershipHistory.isLoadingMore);
	const histories = $derived([workStateHistory, membershipHistory]);
	const isActivityPending = $derived(histories.some((history) => !history.entries && !history.loadMoreError));
	const failedHistories = $derived(histories.filter((history) => !history.entries).map((history) => history.loadMoreError));
	const activityError = $derived(histories.find((history) => history.entries && history.loadMoreError)?.loadMoreError ?? '');

	function loadMoreActivity() {
		if (workStateHistory.hasMore) void workStateHistory.loadMore();
		if (membershipHistory.hasMore) void membershipHistory.loadMore();
	}

	// What one work state entry says. A first assertion (no previous
	// value, migration 00043 leaves it NULL) and a move are different
	// sentences: "changed from blank to New York" would invent a change.
	// Neither names this Practice, since 00043 records none (#459).
	function workStateWhat(change: WorkStateEntry): string {
		const sentence = change.previousWorkState
			? `Changed from ${workStateName(change.previousWorkState)} to ${workStateName(change.workState)}`
			: `Reported ${workStateName(change.workState)}`;
		return change.beforeJoining ? `${sentence} (before joining this Practice)` : sentence;
	}

	// Offboarding or a lost device: ends every session this Staff member
	// holds, on every device, at once -- not sign-out, which ends only the
	// browser asking (#154). Rethrown so ConfirmDialog stays open with the
	// error inside it (#804).
	async function handleEndSessions() {
		endSessionsError = '';
		isSessionsEnded = false;
		try {
			await endSessions(apiFetchWithSession, route.practiceId, route.staffId);
			isSessionsEnded = true;
		} catch (error_) {
			endSessionsError = error_ instanceof Error ? error_.message : "We couldn't end the sessions. Try again.";
			throw error_;
		}
	}

	const subject = $derived(route.isOwnRecord ? 'You' : name);
	const possessive = $derived(route.isOwnRecord ? 'Your' : `${name}'s`);

	// Ends the Membership: reach over this Practice stops, the Staff
	// account and everything done here stay (#291). The page is about a
	// Membership that no longer exists, so the save lands on the roster
	// and says so there.
	async function handleRemove() {
		removeError = '';
		try {
			await removeMember(apiFetchWithSession, route.practiceId, route.staffId);
		} catch (error_) {
			removeErrorLinks = openOfferLinks(route.practiceId, error_);
			removeError = error_ instanceof Error ? error_.message : "We couldn't remove this Staff member. Try again.";
			throw error_;
		}
		await gotoWithOutcome(
			rosterHref(route.practiceId),
			route.isOwnRecord ? 'You were removed from this Practice.' : `${name} was removed from this Practice.`
		);
	}
</script>

{#snippet actions()}
	<!--
		#694's way in to vouching, moved here from the roster row.
		A Link, not a Button: it only navigates, to a screen with a
		consequence to read and a re-authentication of its own.
	-->
	<Link
		href={resolve('/practices/[practiceId]/staff/[staffId]/mfa-recovery', { practiceId: route.practiceId, staffId: route.staffId })}
		label="Send a recovery code"
	/>
{/snippet}

{#snippet changeRoles()}
	<Link
		href={resolve('/practices/[practiceId]/staff/[staffId]/roles', { practiceId: route.practiceId, staffId: route.staffId })}
		label="Change"
		describedBy={rolesId}
	/>
{/snippet}

{#snippet changeEmployment()}
	<Link
		href={resolve('/practices/[practiceId]/staff/[staffId]/employment-type', { practiceId: route.practiceId, staffId: route.staffId })}
		label="Change"
		describedBy={employmentId}
	/>
{/snippet}

{#snippet changeColor()}
	<Link
		href={resolve('/practices/[practiceId]/staff/[staffId]/color', { practiceId: route.practiceId, staffId: route.staffId })}
		label="Change"
		describedBy={colorId}
	/>
{/snippet}

{#snippet summary()}
	<div class="facts-card"><RecordFacts {facts} arrangement="card" /></div>
{/snippet}

{#snippet lead()}
	<Avatar size="lg" personId={route.staffId} pictureOf={route.staffId} />
{/snippet}

{#snippet addToClient()}
	<Button label="Add to a Client" variant="link" onClick={() => (isAddOpen = true)} />
{/snippet}

{#snippet clientsSection()}
	<MemberClients {clients} practiceId={route.practiceId} staffId={route.staffId} {name} isOwnRecord={route.isOwnRecord} bind:isAddOpen canAdd={isAddOffered} />
{/snippet}

{#snippet activitySection()}
	{#if isActivityPending}
		<Skeleton variant="row" lines={3} label="Loading activity" />
	{:else}
		{#each failedHistories as failed (failed)}
			<Notice variant="error" message={failed} />
		{/each}
		{#if workStateHistory.entries || membershipHistory.entries}
			{#if zoneNote}
				<Text text={zoneNote} tone="muted" />
			{/if}
			{#if activityLines.length === 0 && !hasMoreActivity}
				<EmptyState message="Nothing recorded." />
			{:else}
				<ActivityDays
					timeZone={practiceTimeZone()}
					entries={historyEntries(activityLines, practiceTimeZone())}
					more={{
						hasMore: hasMoreActivity,
						isLoading: isLoadingMoreActivity,
						error: activityError,
						onLoadMore: loadMoreActivity
					}}
				/>
			{/if}
		{/if}
	{/if}
{/snippet}

{#snippet accessSection()}
	<stack-l space="var(--space-related)">
		<div class="flush">
			<Button label="End sessions everywhere" variant="text" onClick={openEndSessions} />
		</div>
		<div>
			{#if route.isOwnRecord && isOnlyOwner}
				<Link
					href={resolve('/practices/[practiceId]/settings/delete', { practiceId: route.practiceId })}
					label="Delete this Practice"
					variant="error"
				/>
			{:else}
				<div class="flush"><Button label="Remove from this Practice" variant="quiet-destructive" onClick={openRemove} /></div>
			{/if}
		</div>
		{#if route.isOwnRecord && isOnlyOwner}
			<Text text="You're the only Owner, so you can't remove yourself. To close this Practice, delete it in Settings." tone="variant" />
		{/if}
		{#if isSessionsEnded}
			<Notice variant="status" message="Sessions ended." />
		{/if}
	</stack-l>

	<ConfirmDialog
		bind:open={isEndSessionsOpen}
		title="End sessions everywhere"
		consequence={endSessionsError
			? undefined
			: `${subject} ${route.isOwnRecord ? 'are' : 'is'} signed out on every device immediately.`}
		confirmLabel="End sessions everywhere"
		error={endSessionsError}
		onConfirm={handleEndSessions}
	/>
	<ConfirmDialog
		bind:open={isRemoveOpen}
		title="Remove from this Practice"
		consequence={`${subject} ${route.isOwnRecord ? 'lose' : 'loses'} access to this Practice's Clients immediately. ${possessive} account, and everything done here, stays.`}
		confirmLabel="Remove from this Practice"
		error={removeError}
		errorLinks={removeErrorLinks}
		onConfirm={handleRemove}
	/>
{/snippet}

<RecordDetail
	title={name}
	lead={member ? lead : undefined}
	{outcome}
	{summary}
	summaryRows={[
		{ label: 'Email address', value: 'given.family@example.com' },
		{ label: 'Roles', value: 'Doula', action: canChange ? 'Change' : undefined },
		{ label: 'Employment type', value: 'Employee', action: canChange ? 'Change' : undefined },
		{ label: 'Works from', value: 'New York, self-reported Oct 31, 2026' }
	]}
	actions={isRecoveryOffered ? actions : undefined}
	sections={[
		{ heading: 'Clients', content: clientsSection, aside: isAddOffered && clients.list.entries?.length !== 0 ? addToClient : undefined },
		{ heading: 'Activity', content: activitySection },
		...(canChange ? [{ heading: 'Access', content: accessSection }] : [])
	]}
	read={memberRead.frame('Loading this Staff member')}
/>

<style>
	@layer components {
		.facts-card {
			max-inline-size: var(--form-max);
		}

		.flush {
			margin-inline-start: calc(-1 * var(--space-4));
		}
	}
</style>
