<script lang="ts">
	import { connectionOr } from '#lib/formErrors.js';
	import { onDestroy, untrack } from 'svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		downloadAttachment,
		loadAttachmentPreviews,
		loadMessagesPage,
		sendMessage
	} from '#lib/engagementDetail.js';
	import { messagesWithUnsent } from '#lib/unsentOverlay.js';
	import { isUnsentId } from '#lib/unsentWrites.svelte.js';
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
	const read = new PageRead<Message[]>();
	const stored = $derived(read.value ?? []);
	const messages = $derived(messagesWithUnsent(engagementId, stored));
	const isLoaded = $derived(read.state.status !== 'loading');
	let downloadError = $state('');
	const error = $derived(downloadError || (read.state.status === 'failed' ? read.state.message : ''));
	const attachmentPreviewURLs = $state<Record<string, string>>({});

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

	$effect(() => {
		void read.load(
			async () => {
				const loaded = await loadMessagesPage(apiFetchWithSession, { practiceId, engagementId }, '');
				return loaded.items;
			},
			"We couldn't load the Messages.",
			`panel-messages ${practiceId} ${engagementId}`
		);
	});

	$effect(() => {
		const items = read.value;
		if (items) untrack(() => void refreshPreviews(items).catch(() => {}));
	});

	onDestroy(() => {
		for (const url of Object.values(attachmentPreviewURLs)) URL.revokeObjectURL(url);
	});

	async function send(body: string, attachment: File | undefined): Promise<void> {
		const created = await sendMessage(apiFetchWithSession, reference, body, attachment);
		// Kept on the device: the Client still waits, and the thread shows it as not sent.
		if (isUnsentId(created.messageId)) return;
		read.set([...stored, created]);
		onReplied();
	}

	async function download(messageId: string, filename: string) {
		try {
			triggerBlobDownload(await downloadAttachment(apiFetchWithSession, reference, messageId), filename);
		} catch (error_) {
			downloadError = connectionOr(error_, "We couldn't download the attachment. Try again.");
		}
	}
</script>

<section class="messages" aria-label="Messages">
	<div class="head">
		<Heading level={3} variant="card" text="Messages" />
		<Link href={allMessagesHref} label="All messages" variant="secondary" />
	</div>
	{#if !isLoaded}
		<Skeleton label="Loading the Messages" />
	{:else if error && messages.length === 0}
		<Notice variant="error" message={error} />
	{:else}
		<MessageThread
			keeps="message:{engagementId}"
			{timeZone}
			messages={sinceLastReply}
			{error}
			hasMore={false}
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
			gap: var(--space-2) var(--space-4);
		}
	}
</style>
