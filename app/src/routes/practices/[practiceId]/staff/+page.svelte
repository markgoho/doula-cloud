<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { beginRefresh, dropHeld, heldRead, hold, holdKey, isRefusedRead, whenAtRest, writesSoFar } from '#lib/heldReads.svelte.js';
	import { loadStaff, revokeInvitation, type InvitationSummary, type StaffSummary } from '#lib/staff.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
import Notice from '#lib/components/atoms/Notice.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
		import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import SearchField from '#lib/components/molecules/SearchField.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { isSearchShown, searchResultWords } from '#lib/listSearch.js';
	import { SettledSearch } from '#lib/settledSearch.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
		import { canActOnRoster, isOwnerOrAdmin, membershipSummary } from '#lib/roles.js';
	import { errorKindForStatus, type ErrorKind } from '#lib/errorPage.js';
	import { RefusalError, type ErrorLink } from '#lib/formErrors.js';
	import { openOfferLinks } from '#lib/openOffers.js';
	import FailedRead from '../FailedRead.svelte';
	import type { PracticeSession } from '../+layout.js';
	import { memberHref } from './[staffId]/member.js';

	const session = $derived((page.data as { session: PracticeSession }).session);

	// What the act that led here did, if one did: a removal on a Staff
	// member's page (#2041). Read once, while the page renders.
	const outcome = takeOutcome(page.url);

	let members = $state<StaffSummary[]>([]);
	// Only the Invitations grow: the Members roster stays whole (#446 --
	// it is bounded, unlike the Invitation history), so it needs no cursor
	// of its own.
	const invitations = new PaginatedList<InvitationSummary>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			const roster = await loadStaff(apiFetchWithSession, page.params.practiceId!, cursor);
			return roster.invitations;
		},
		failureMessage: "We couldn't load more invitations."
	});
	// A roster read that failed draws the page `practices/+error.svelte`
	// would, as Credits does (#2261): the roster is Owner-and-Admin, so a
	// Doula who types the address meets "You cannot view this" and a way
	// to her Practice, not the API's sentence under a link to invite
	// somebody, which she is refused too. `loadStaff` throws a
	// `RefusalError` with the status and code; a read that never reached the
	// server throws another error and is ours.
	let failure = $state<ErrorKind>();
	let isLoaded = $state(false);

	const search = new SettledSearch();
	const shownMembers = $derived(
		members.filter((member) => member.name.toLocaleLowerCase().includes(search.applied.toLocaleLowerCase()))
	);
	const searchResult = $derived(searchResultWords({ count: shownMembers.length, one: 'person', many: 'people', none: 'No one matches' }));

	const revokeError = $state<Record<string, string>>({});
	const revokeErrorLinks = $state<Record<string, readonly ErrorLink[]>>({});
	let confirmRevokeInvitationId = $state('');

	/*
	 * A member is a person, not a row of columns (ADR-0077): an avatar in
	 * her hue, her name as the one link, her roles and employment type
	 * under it, and one status pill where something needs her Owner.
	 * Everything else about her is on her own page.
	 */

	type Roster = Awaited<ReturnType<typeof loadStaff>>;

	function drawRoster(roster: Roster) {
		members = roster.members;
		invitations.reset(roster.invitations);
		isLoaded = true;
	}

	// Held for a return visit (#3603, ADR-0078): drawn at once, read again behind it.
	async function loadRoster() {
		const key = holdKey('staff', []);
		const writes = writesSoFar();
		const held = isLoaded ? undefined : heldRead<Roster>(key);
		if (held) drawRoster(held.value);
		const endRefresh = held ? beginRefresh() : undefined;
		try {
			const roster = await loadStaff(apiFetchWithSession, page.params.practiceId!);
			hold(key, roster, writes);
			endRefresh?.('fresh');
			if (held) {
				whenAtRest(() => {
					if (writes === writesSoFar()) drawRoster(roster);
				});
			} else {
				drawRoster(roster);
			}
		} catch (error_) {
			if (held && !isRefusedRead(error_)) {
				endRefresh?.('failed');
				return;
			}
			endRefresh?.('gone');
			dropHeld(key);
			isLoaded = false;
			failure = error_ instanceof RefusalError && error_.status ? errorKindForStatus(error_.status, error_.code) : 'problem';
		}
	}

	onMount(loadRoster);

	function openRevoke(invitationId: string) {
		revokeError[invitationId] = '';
		confirmRevokeInvitationId = invitationId;
	}

	async function handleRevoke(invitationId: string) {
		revokeError[invitationId] = '';
		try {
			await revokeInvitation(apiFetchWithSession, page.params.practiceId!, invitationId);
			await loadRoster();
		} catch (error_) {
			// Rethrown so ConfirmDialog's own contract (left open on a
			// rejected onConfirm) holds and the error renders inside the
			// dialog rather than behind it (#804).
			revokeErrorLinks[invitationId] = openOfferLinks(page.params.practiceId!, error_);
			revokeError[invitationId] =
				error_ instanceof Error ? error_.message : "We couldn't revoke the invitation. Try again.";
			throw error_;
		}
	}
</script>

{#snippet content()}
	{#if isLoaded}
		{#if isSearchShown({ count: members.length, isSearching: search.typed !== '' })}
			<SearchField label="Find a person by name" value={search.typed} onInput={(value) => (search.typed = value)} result={searchResult} />
		{/if}
		{#if shownMembers.length === 0 && search.applied !== ''}
			<EmptyState message="No one matches" action={{ label: 'Clear search', onClick: () => (search.typed = '') }} />
		{/if}
		<ul class="people">
			{#each shownMembers as member (member.staffId)}
				<li class="person member">
					<Avatar size="md" personId={member.staffId} pictureOf={member.staffId} />
					<div class="who">
						<Link href={memberHref(page.params.practiceId!, member.staffId)} label={member.name} />
						<span class="line">{membershipSummary(member.roles, member.employmentType)}</span>
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<Skeleton variant="row" lines={6} label="Loading your Staff" />
	{/if}

	{#if !isLoaded || invitations.items.length > 0}
		<stack-l space="var(--space-related)">
			<Heading level={2} text="Pending invitations" />
			{#if isLoaded}
				<ul class="people">
					{#each invitations.items as invitation (invitation.invitationId)}
						<li class="person">
							<Avatar size="md" />
							<div class="who">
								<span id="invitation-{invitation.invitationId}-name">{invitation.address}</span>
								<span class="line">{membershipSummary(invitation.roles, invitation.employmentType)}</span>
							</div>
							{#if invitation.deliveryFailed}
								<Badge label="Not delivered" variant="error" />
							{:else if invitation.expired}
								<Badge label="Expired" variant="neutral" />
							{:else}
								<Badge label="Invited" variant="accent" />
							{/if}
							{#if canActOnRoster(session, invitation.roles)}
								<div class="acts">
									{#if !invitation.expired}
										<Link
											href={resolve('/practices/[practiceId]/staff/invitations/[invitationId]', {
												practiceId: page.params.practiceId!,
												invitationId: invitation.invitationId
											})}
											label="Change"
											describedBy="invitation-{invitation.invitationId}-name"
										/>
									{/if}
									<Button
										label="Revoke"
										variant="text"
										describedBy="invitation-{invitation.invitationId}-name"
										onClick={() => openRevoke(invitation.invitationId)}
									/>
								</div>
								<ConfirmDialog
									bind:open={
										() => confirmRevokeInvitationId === invitation.invitationId,
										(value) => {
											if (!value) confirmRevokeInvitationId = '';
										}
									}
									title="Revoke invitation"
									consequence={`The invitation to ${invitation.address} no longer works.`}
									confirmLabel="Revoke invitation"
									error={revokeError[invitation.invitationId]}
									errorLinks={revokeErrorLinks[invitation.invitationId]}
									onConfirm={() => handleRevoke(invitation.invitationId)}
								/>
							{/if}
						</li>
					{/each}
				</ul>
				{#if invitations.loadMoreError}
					<Notice variant="error" message={invitations.loadMoreError} />
				{/if}
				{#if invitations.hasMore}
					<div>
						<Button
							label={invitations.loadMoreError ? 'Try again' : 'Load more'}
							variant="secondary"
							loading={invitations.isLoadingMore}
							onClick={() => invitations.loadMore()}
						/>
					</div>
				{/if}
			{:else}
				<Skeleton variant="row" lines={2} />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet actions()}
	<Link
		href={resolve('/practices/[practiceId]/invite', { practiceId: page.params.practiceId! })}
		label="Invite a Staff member"
		variant="start"
	/>
{/snippet}

{#if failure}
	<FailedRead kind={failure} />
{:else}
	<ListPage title="Staff" {outcome} actions={isOwnerOrAdmin(session) ? actions : undefined} {content} />
{/if}

<style>
	@layer components {
		.people {
			display: grid;
			/* tokens:ignore -- the narrowest a person card is worth setting: avatar, a name and a roles line */
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.person {
			position: relative;
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
			align-items: center;
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.member:hover {
			background-color: var(--color-surface-container-high);
		}

		.member :global(a) {
			color: var(--color-on-surface);
			font-weight: var(--font-weight-semibold);
			text-decoration: none;
		}

		.member :global(a)::after {
			content: '';
			position: absolute;
			inset: 0;
		}

		.who {
			display: flex;
			flex: 1 1 8rem;
			flex-direction: column;
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.acts {
			display: flex;
			align-items: center;
		}

		.line {
			color: var(--color-on-surface-variant);
		}
	}
</style>
