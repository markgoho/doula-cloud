<script lang="ts">
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import MessageThread from '#lib/components/organisms/MessageThread.svelte';
	import type { Properties } from './MessagesPane.types.js';
	import OutOfDateNotice from './OutOfDateNotice.svelte';

	let {
		section,
		timeZone,
		clientName,
		invite,
		inviteControl,
		inviteRefusal,
		inviteResult,
		blockedAddress,
		loadFailure
	}: Properties = $props();

	const isInviteLead = $derived(invite.signIn.state === 'neverInvited' && section.isEmpty);
	const reload = () => section.load();
</script>

{#if !section.hasSettled}
	<Skeleton label="Loading the Messages" />
{:else if section.error}
	{@render loadFailure('the Messages', reload)}
{/if}
{@render inviteResult()}
{#if section.isShown}
	<OutOfDateNotice what="Messages" isOutOfDate={section.isOutOfDate} onRetry={reload} />
{/if}
{#if section.isShown && isInviteLead}
	{@render inviteRefusal()}
	<EmptyState
		message={`No Messages yet. ${clientName} has not set up Client sign-in yet.`}
		action={{ label: invite.label, onClick: invite.send }}
	/>
{:else if section.isShown}
	<MessageThread
		keeps="message"
		{timeZone}
		messages={section.messages}
		error={section.threadError}
		hasMore={false}
		isLoadingOlder={section.isLoadingOlder}
		onLoadOlder={section.showEarlier}
		onSend={section.send}
		onDownloadAttachment={section.download}
		attachmentPreviewURLs={section.attachmentPreviewURLs}
		ownSide="staff"
		replyLabel={`Message ${clientName.split(' ', 1)[0]}`}
		emptyMessage=""
		composeRequest={section.composeRequest}
		landsOnNewest={false}
		isDocked={false}
		cannotSendReason={invite.block}
	/>
	<!-- The way out the block names, beside it (#2004). -->
	{#if invite.signIn.state === 'blocked'}
		{@render blockedAddress()}
	{:else if invite.signIn.offer === 'new'}
		{@render inviteRefusal()}
		<div>{@render inviteControl()}</div>
	{/if}
{/if}
