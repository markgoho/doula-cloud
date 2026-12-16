<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		downloadAttachment,
		loadAttachmentPreviews,
		loadMessagesPage,
		sendMessage
	} from '#lib/engagementDetail.js';
	import { triggerBlobDownload } from '#lib/blobDownload.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import MessageThread, { type Message } from '#lib/components/organisms/MessageThread.svelte';

	interface Properties {
		practiceId: string;
		engagementId: string;
		firstName: string;
		timeZone: string;
		allMessagesHref: string;
		/**
		Called once a reply is stored: the Client no longer waits.
		*/
		onReplied: () => void;
	}

	let { practiceId, engagementId, firstName, timeZone, allMessagesHref, onReplied }: Properties = $props();

	const reference = $derived({ practiceId, engagementId });
	let messages = $state<Message[]>([]);
	let hasMore = $state(false);
	let isLoaded = $state(false);
	let error = $state('');
	let attachmentPreviewURLs = $state<Record<string, string>>({});

	const sinceLastReply = $derived.by(() => {
		const lastStaff = messages.findLastIndex((message) => message.senderType === 'staff');
		return messages.slice(Math.max(0, lastStaff));
	});

	async function refreshPreviews(items: Message[]) {
		Object.assign(
			attachmentPreviewURLs,
			await loadAttachmentPreviews(apiFetchWithSession, reference, items, attachmentPreviewURLs)
		);
	}

	onMount(async () => {
		try {
			const loaded = await loadMessagesPage<Message>(apiFetchWithSession, reference, '');
			messages = loaded.items;
			hasMore = loaded.hasMore;
			isLoaded = true;
			await refreshPreviews(messages);
		} catch {
			error = 'We could not load the Messages.';
			isLoaded = true;
		}
	});

	onDestroy(() => {
		for (const url of Object.values(attachmentPreviewURLs)) URL.revokeObjectURL(url);
	});

	async function send(body: string, attachment: File | undefined): Promise<void> {
		const created = await sendMessage<Message>(apiFetchWithSession, reference, body, attachment);
		messages = [...messages, created];
		await refreshPreviews([created]);
		onReplied();
	}

	async function download(messageId: string, filename: string) {
		try {
			triggerBlobDownload(await downloadAttachment(apiFetchWithSession, reference, messageId), filename);
		} catch {
			error = 'We could not download the attachment.';
		}
	}
</script>

<section class="messages" aria-labelledby="overview-messages">
	<div class="head">
		<Heading level={3} variant="card" text="Messages" id="overview-messages" />
		<Link href={allMessagesHref} label="All messages" variant="secondary" />
	</div>
	{#if !isLoaded}
		<Skeleton label="Loading the Messages" />
	{:else if error && messages.length === 0}
		<Notice variant="error" message={error} />
	{:else}
		<MessageThread
			{timeZone}
			messages={sinceLastReply}
			{error}
			{hasMore}
			isLoadingOlder={false}
			onLoadOlder={() => {}}
			onSend={send}
			onDownloadAttachment={download}
			{attachmentPreviewURLs}
			ownSide="staff"
			replyLabel={`Message ${firstName}`}
			emptyMessage="No Messages yet."
			landsOnNewest={false}
		/>
	{/if}
</section>

<style>
	@layer components {
		.messages {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-2) var(--space-4);
		}
	}
</style>
