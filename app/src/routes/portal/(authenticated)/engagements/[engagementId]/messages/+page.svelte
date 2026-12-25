<script lang="ts">
	/*
	 * The Client's side of the message thread, on its own route.
	 *
	 * It used to render inside the portal hub. Once Messages became a
	 * destination in the portal's nav (#431) the thread needed one home,
	 * and a nav item pointing at a section of another page is a nav item
	 * that lies about where it goes.
	 */
	import { onDestroy, onMount, untrack } from 'svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import type { CursorPage } from '#lib/paginatedList.svelte.js';
	import { ThreadPages } from '#lib/threadPages.svelte.js';
	import { readRoute, routePath, routeRequest } from '#lib/bffRoute.js';
	import { portalZoneNote } from '#lib/portalVisits.js';
	import { rememberDoulaColors } from '#lib/personHue.js';
	import { rememberPortalPictures } from '#lib/personPictures.svelte.js';
	import { readerTimeZone } from '#lib/zonedTime.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import { CONNECTION_PROBLEM, refusalError } from '#lib/formErrors.js';
	import { subscribeToThreadPushMessages } from '#lib/pushRefresh.js';
	import UrgentCall from '#lib/components/molecules/UrgentCall.svelte';
	import MessageThread, { type Message } from '#lib/components/organisms/MessageThread.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	// Every change to the thread goes through `thread`, so a refresh that
	// lands behind a held thread never takes out a Message sent meanwhile.
	const thread = new PageRead<CursorPage<Message>>({ hold: 'portal-messages', holdSearch: [] });
	const pages = new ThreadPages<Message>({
		read: () => thread.value,
		write: (next) => thread.set(next),
		loadPage,
		failureMessage: "We couldn't load older messages."
	});
	const messages = $derived(pages.items);
	let downloadError = $state('');
	const threadError = $derived(thread.state.status === 'failed' ? thread.state.message : '');
	// Object URLs for image attachments, keyed by messageId, so images
	// render inline in the thread (not just downloadable) -- fetched via
	// apiFetchWithSession since the attachment endpoint requires the
	// caller's session cookie, which a plain <img src> can't send.
	const attachmentPreviewURLs = $state<Record<string, string>>({});
	let unsubscribePushMessages: () => void = () => {};

	/*
	 * #2210: at 11pm, with a photo, the question is "did that go through,
	 * and will anyone see it tonight?". It says it went, to whom, where a
	 * reply arrives, and that a message is not an alarm (ADR-0002), in
	 * the Notifications screen's words for the same fact. No reply time
	 * is promised: nothing records one. Where the Practice set a number for
	 * urgent calls (#3933), it stands above the reply row and says the last
	 * part itself.
	 */
	const urgentPhone = $derived(page.data.urgentCallPhone as string | undefined);
	// A person the care is shared with has no doula of their own to call.
	const urgentCallTo = $derived(page.data.supportAccess ? page.data.practiceName : 'your doula');
	const sentConfirmation = $derived(
		`Message sent to ${page.data.practiceName || 'your doula'}. A reply will show here.${urgentPhone ? '' : ` If it's urgent, call ${urgentCallTo}.`}`
	);

	const zoneNote = $derived(
		portalZoneNote(page.data.practiceName ?? '', page.data.practiceTimezone, readerTimeZone(), new Date())
	);

	onDestroy(() => {
		for (const url of Object.values(attachmentPreviewURLs)) {
			URL.revokeObjectURL(url);
		}
		unsubscribePushMessages();
	});

	const LIST = 'GET /api/portal/engagements/{engagementId}/messages' as const;
	const SEND = 'POST /api/portal/engagements/{engagementId}/messages' as const;
	const ATTACHMENT = 'GET /api/portal/engagements/{engagementId}/messages/{messageId}/attachment' as const;

	async function loadAttachmentPreviews(items: Message[]) {
		await Promise.all(
			items
				.filter(
					(m) =>
						m.attachmentContentType?.startsWith('image/') &&
						!Object.hasOwn(attachmentPreviewURLs, m.messageId)
				)
				.map(async (m) => {
					const response = await apiFetchWithSession(routePath(ATTACHMENT, { engagementId: page.params.engagementId!, messageId: m.messageId }));
					if (!response.ok) return;
					const blob = await response.blob();
					attachmentPreviewURLs[m.messageId] = URL.createObjectURL(blob);
				})
		);
	}

	function rememberThreadFaces(items: Message[]) {
		rememberPortalPictures(
			page.params.engagementId!,
			items.map((message) => message.senderPicture)
		);
		rememberDoulaColors(items.map((message) => ({ name: message.senderName, color: message.senderColor })));
	}

	async function loadPage(cursor: string): Promise<CursorPage<Message>> {
		const query = cursor ? new URLSearchParams({ cursor }) : undefined;
		const response = await apiFetchWithSession(routePath(LIST, { engagementId: page.params.engagementId! }, query));
		if (!response.ok) {
			throw await refusalError(response);
		}
		const data = await readRoute(LIST, response);
		rememberThreadFaces(data.items);
		return { items: data.items.toReversed(), nextCursor: data.nextCursor, hasMore: data.hasMore };
	}

	const fetchThread = () => loadPage('');

	$effect(() => {
		const items = messages;
		untrack(() => void loadAttachmentPreviews(items));
	});

	onMount(async () => {
		await thread.load(fetchThread, "We couldn't load the messages.");

		// #61: an open service worker push message ("a new Message arrived
		// on this Engagement") triggers a refetch -- see push.ts's
		// PUSH_MESSAGE_TYPE doc comment for why the service worker can't
		// just fetch this itself.
		unsubscribePushMessages = subscribeToThreadPushMessages(page.params.engagementId!, () => {
			void pages.refresh(() => thread.refresh(fetchThread, "We couldn't load the messages."));
		});
	});

	async function handleLoadOlderMessages() {
		downloadError = '';
		await pages.loadOlder();
	}

	/*
	 * Throws on a refusal, as a RefusalError carrying the BFF's `details`,
	 * so MessageThread's compose form shows it against the field it names
	 * (#1952). The thread holds the send's busy state and its refusals.
	 */
	/*
	 * With no signal the browser's own request fails outright. The portal
	 * keeps nothing on the device and queues no write (ADR-0059, position
	 * 4), so the send is refused in position 5's words and the draft stays
	 * in the box; only a stored Message is ever said to be sent.
	 */
	async function postMessage(init: RequestInit): Promise<Response> {
		try {
			return await apiFetchWithSession(...routeRequest(SEND, { engagementId: page.params.engagementId! }, init));
		} catch {
			throw new Error(CONNECTION_PROBLEM);
		}
	}

	async function sendThreadMessage(body: string, attachment: File | undefined): Promise<void> {
		let response: Response;
		if (attachment) {
			const form = new FormData();
			form.set('body', body);
			form.set('attachment', attachment);
			response = await postMessage({ body: form });
		} else {
			response = await postMessage({
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ body })
			});
		}
		if (!response.ok) throw await refusalError(response);

		pages.add(await readRoute(SEND, response));
	}

	async function handleDownloadAttachment(messageId: string, filename: string) {
		const response = await apiFetchWithSession(routePath(ATTACHMENT, { engagementId: page.params.engagementId!, messageId }));
		if (!response.ok) {
			downloadError = await apiErrorMessage(response);
			return;
		}

		const blob = await response.blob();
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		link.click();
		URL.revokeObjectURL(url);
	}
</script>

{#snippet urgentCall()}
	<UrgentCall phone={urgentPhone} line={page.data.urgentCallLine} />
{/snippet}

{#snippet content()}
	{#if zoneNote}
		<Text text={zoneNote} tone="muted" />
	{/if}
	<MessageThread
		timeZone={page.data.practiceTimezone}
		{messages}
		error={pages.error || downloadError || threadError}
		hasMore={pages.hasMore}
		isLoadingOlder={pages.isLoadingOlder}
		onLoadOlder={handleLoadOlderMessages}
		onSend={sendThreadMessage}
		onDownloadAttachment={handleDownloadAttachment}
		{attachmentPreviewURLs}
		ownSide="client"
		readerSenderType="client"
		readerSupportPersonId={page.data.supportAccess?.id}
		showsFaces
		{sentConfirmation}
		aboveReply={urgentCall}
	/>
{/snippet}

<DocumentPage title="Messages" serviceName={page.data.practiceName} {content} />
