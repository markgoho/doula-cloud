<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ClientDetail } from '#lib/clientDetail.js';
	import { holdChangeFocus } from '#lib/changeFocus.js';
	import { formatAddress, formatPhoneNumber, smsHref } from '#lib/contactDetails.js';
	import { formatCalendarDay, formatInstantThisYear } from '#lib/dates.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { blockedAddressReason, blockedAddressTitle, hasFailedDelivery, signInInvite } from '#lib/portalInvite.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import { detailsChangeHref, detailsHref } from './details/details.js';
	import { FAMILY_NAME_ID, PREFERRED_NAME_ID } from '../questions/questionJourney.js';
	import { detailsGiven, mapsHref } from './clientSections.js';

	interface DetailRow extends SummaryListRow {
		kind?: 'blank' | 'phone' | 'address' | 'portal';
		slug?: string;
		href?: string;
		addLabel?: string;
	}

	interface Properties {
		detail: ClientDetail;
		name: string;
		practiceId: string;
		clientId: string;
		engagementId?: string;
		isEditable: boolean;
		canActOnInvite: boolean;
		canOpenBlockedAddresses: boolean;
		canJoin: boolean;
		hasCare: boolean;
		isInviteBusy: boolean;
		inviteSent: string;
		inviteLink: string;
		inviteError: string;
		runLabel: string;
		saved?: { slug: string; message: string };
		onInvite: () => void;
	}

	let {
		detail,
		name,
		practiceId,
		clientId,
		engagementId,
		isEditable,
		canActOnInvite,
		canOpenBlockedAddresses,
		canJoin,
		hasCare,
		isInviteBusy,
		inviteSent,
		inviteLink,
		inviteError,
		runLabel,
		saved,
		onInvite
	}: Properties = $props();

	const textHref = $derived(detail.erasedAt ? undefined : smsHref(detail.phone)); // contact:ignore -- a texting address, not a drawn number
	const address = $derived(formatAddress(detail));
	const maps = $derived(mapsHref(detail));
	const blankWords = $derived(detail.erasedAt ? 'Erased' : 'Not given');

	const counts = $derived(detailsGiven(detail));
	const missing = $derived(counts.total - counts.given);
	const isRunShown = $derived(isEditable && missing > 0);

	const changeHref = (slug: string, field?: string) => detailsChangeHref({ practiceId, clientId, engagementId }, slug, field);

	function row(label: string, value: string, slug: string, changes: string, add: string, field?: string): DetailRow {
		if (detail.erasedAt) return { label, value: 'Erased' };
		const href = changeHref(slug);
		if (!value) {
			return isEditable
				? { label, value: '', kind: 'blank', slug, href: changeHref(slug, field), addLabel: add }
				: { label, value: blankWords };
		}
		return isEditable ? { label, value, changes, slug, href } : { label, value };
	}

	const who = $derived([
		row('Given name', detail.givenName, 'name', 'given name', 'Add a given name'),
		row('Family name', detail.familyName, 'name', 'family name', 'Add a family name', FAMILY_NAME_ID),
		row('Preferred name', detail.preferredName, 'name', 'preferred name', 'Add a preferred name', PREFERRED_NAME_ID),
		row(
			'Date of birth',
			detail.dateOfBirth ? formatCalendarDay(detail.dateOfBirth) : '',
			'date-of-birth',
			'date of birth',
			'Add a date of birth'
		)
	]);

	const reach = $derived([
		row('Email address', detail.email, 'email', 'email address', 'Add an email address'),
		{ ...row('Phone number', formatPhoneNumber(detail.phone), 'phone', 'phone number', 'Add a phone number'), ...(textHref && { kind: 'phone' as const }) },
		{ label: 'Client sign-in', value: '', kind: 'portal' as const }
	] as DetailRow[]);

	const lives = $derived([
		{ ...row('Address', address, 'address', 'address', 'Add an address'), ...(address && !detail.erasedAt && { kind: 'address' as const }) }
	] as DetailRow[]);

	const dates = $derived(detail.portalInvite);
	const zone = $derived(practiceTimeZone());
	const onDay = (value: string) => formatInstantThisYear(value, zone);
	const status = $derived(detail.portalInviteStatus);
	const signIn = $derived(signInInvite({ ...detail, isErased: Boolean(detail.erasedAt), hasEmail: Boolean(detail.email) }));
	const inviteHref = $derived(changeHref('email'));
	const canSend = $derived(canActOnInvite && hasCare && signIn.offer !== 'none' && signIn.state !== 'otherRecord');
</script>

{#snippet changeAction(row: DetailRow)}
	<Link
		href={row.href!}
		label="Change"
		ariaLabel="Change {row.changes}"
		variant="secondary"
		onClick={() => holdChangeFocus(row.slug!)}
	/>
{/snippet}

{#snippet portalWords()}
	{#if signIn.state === 'erased'}
		Erased
	{:else if signIn.state === 'signedIn'}
		{dates?.acceptedAt ? `Signed in to the portal ${onDay(dates.acceptedAt)}` : 'Signed in to the portal'}
	{:else if signIn.state === 'blocked'}
		<Badge label={blockedAddressTitle} variant="error" />
		<div>{blockedAddressReason}</div>
		{#if canOpenBlockedAddresses}
			<Link href={resolve('/practices/[practiceId]/settings/blocked-addresses', { practiceId })} label="Blocked email addresses" />
		{/if}
	{:else if hasFailedDelivery(detail)}
		<Badge label="Not delivered" variant="error" />
		The email to this address bounced. Check the address, then send again.
		{#if canActOnInvite}<Link href={inviteHref} label="Change the email address" onClick={() => holdChangeFocus('email')} />{/if}
	{:else if status === 'invited'}
		{#if dates?.sentAt}Invited {onDay(dates.sentAt)}, not accepted yet{:else}Invited, not accepted yet{/if}
	{:else if status === 'expired'}
		{dates?.expiresAt ? `Invite expired ${onDay(dates.expiresAt)}` : 'Invite expired'}
	{:else if status === 'revoked'}
		Invite withdrawn
	{:else if status === 'refused'}
		Invite refused: signs in through another record
	{:else if status === 'unlinked'}
		Portal access removed
	{:else if signIn.state === 'noEmail'}
		Not invited. Add an email address first.
	{:else if !hasCare}
		Not invited. An invite is sent once work starts.
	{:else}
		Not invited
	{/if}
	{#if canSend}
		<Button
			label={signIn.state === 'neverInvited' ? 'Send an invite' : 'Send again'}
			variant="link"
			loading={isInviteBusy}
			onClick={onInvite}
		/>
	{/if}
	{#if inviteSent}
		<p tabindex="-1" data-invite-sent>{inviteSent}</p>
	{/if}
	{#if inviteLink}
		<p>Link to share: <code>{inviteLink}</code></p>
	{/if}
	{#if inviteError}
		<Notice variant="error" message={inviteError} />
	{/if}
{/snippet}

{#snippet cell(row: DetailRow)}
	{#if row.kind === 'blank'}
		<Link href={row.href!} label={row.addLabel!} onClick={() => holdChangeFocus(row.slug!)} />
	{:else if row.kind === 'portal'}
		{@render portalWords()}
	{:else if row.kind === 'phone'}
		{row.value}
		<div><Link href={textHref!} label="Send a text" ariaLabel="Send a text to {name}" /></div>
	{:else if row.kind === 'address'}
		{row.value}
		{#if maps}<div><Link href={maps} label="Open in Google Maps" /></div>{/if}
	{:else}
		{row.value}
	{/if}
{/snippet}

{#snippet list(rows: DetailRow[])}
	{#if saved && rows.some((row) => row.slug === saved.slug)}
		<Notice variant="status" message={saved.message} isFocusedOnAppear />
	{/if}
	<SummaryList {rows} action={changeAction}>
		{#snippet value(row)}{@render cell(row)}{/snippet}
	</SummaryList>
{/snippet}

{#if isRunShown}
	<Text text="{counts.given} of {counts.total} details given." />
	<div><Link href={detailsHref(practiceId, clientId, engagementId)} label={runLabel} variant="outline" /></div>
{/if}

<Heading level={3} variant="card" text="Who {name} is" />
{@render list(who)}
<Heading level={3} variant="card" text="How to reach {name}" />
{@render list(reach)}
<Heading level={3} variant="card" text="Where {name} lives" />
{@render list(lives)}

{#if canJoin}
	<Heading level={3} variant="card" text="Same person as another record?" />
	<Text text="If {name} is already in DoulaCloud under another record, the two can be joined into one. Joining can't be undone." />
	<div>
		<Link
			href={`${resolve('/practices/[practiceId]/clients/search', { practiceId })}?for=${encodeURIComponent(clientId)}`}
			label="Find the other record"
		/>
	</div>
{/if}
