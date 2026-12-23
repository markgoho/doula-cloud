<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import UrgentCall from '#lib/components/molecules/UrgentCall.svelte';
	import MessageThread, { type Message } from '#lib/components/organisms/MessageThread.svelte';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): a
	 * message is free text, so it is where a Practice pastes a link -- the
	 * one value a browser will not break (#521) -- and an attachment is
	 * named by whatever the phone that took it called the file.
	 */
	const messages: Message[] = [
		{
			messageId: 'm1',
			senderType: 'staff',
			senderId: 's1',
			senderName: 'Persephone Adeyemi-Wollstonecraft',
			body:
				'Looking forward to our next visit! Your birth plan is at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake — have a read before Thursday.',
			createdAt: '2026-01-01T12:00:00Z'
		},
		{
			messageId: 'm2',
			senderType: 'client',
			senderId: 'c1',
			senderName: 'Anne-Marie Ochieng-Whitfield',
			body: 'Here is the photo you asked for, taken at the appointment this morning.',
			attachmentFilename: 'ultrasound-scan-anne-marie-ochieng-whitfield-2027-09-14.png',
			attachmentContentType: 'image/png',
			createdAt: '2026-01-02T12:00:00Z'
		}
	];

	/*
	 * A thread of real length (#3031): two months, three senders, a run of
	 * one sender's Messages, a day with several, and the Client's last two
	 * unanswered.
	 */
	const long: Message[] = [
		{ messageId: 'l1', senderType: 'staff', senderId: 's1', senderName: 'Priya Raman', body: 'Hi Camille, I am on call for you from 37 weeks.', createdAt: '2026-10-01T14:00:00Z' },
		{ messageId: 'l2', senderType: 'client', senderId: 'c1', senderName: 'Camille Boyd', body: 'Thank you! Is it normal to feel more tired again this week?', createdAt: '2026-10-08T16:30:00Z' },
		{ messageId: 'l3', senderType: 'staff', senderId: 's1', senderName: 'Priya Raman', body: 'Very normal at this stage.', createdAt: '2026-10-08T18:00:00Z' },
		{ messageId: 'l4', senderType: 'staff', senderId: 's1', senderName: 'Priya Raman', body: 'Rest when you can, and we can talk it through at your next visit.', createdAt: '2026-10-08T18:01:00Z' },
		{ messageId: 'l5', senderType: 'client', senderId: 'c1', senderName: 'Camille Boyd', body: 'Should we pack the hospital bag now?', createdAt: '2026-11-20T15:00:00Z' },
		{ messageId: 'l6', senderType: 'staff', senderId: 's2', senderName: 'Renata Alvarez', body: 'Pack it now. Babies come early.', createdAt: '2026-11-20T15:20:00Z' },
		{ messageId: 'l7', senderType: 'client', senderId: 'c1', senderName: 'Camille Boyd', body: 'Done! Could we move Thursday to the afternoon?', createdAt: '2026-12-07T23:00:00Z' },
		{ messageId: 'l8', senderType: 'client', senderId: 'c1', senderName: 'Camille Boyd', body: 'Also, the tightenings this morning came every ten minutes, then stopped.', createdAt: '2026-12-08T11:00:00Z' }
	];

	async function sendNothing() {}

	function onLoadOlder() {}

	function onDownloadAttachment() {}

	const noMessages: ComponentProps<typeof MessageThread> = {
		timeZone: 'America/New_York',
		ownSide: 'staff',
		landsOnNewest: false,
		messages: [],
		error: '',
		hasMore: false,
		isLoadingOlder: false,
		onLoadOlder,
		onSend: sendNothing,
		onDownloadAttachment,
		attachmentPreviewURLs: {}
	};

	const previewImage =
		'data:image/svg+xml,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#cbb7d6"/></svg>'
		);
</script>

{#snippet urgentCall()}
	<UrgentCall phone="+15855550142" line="Labor, bleeding, waters breaking, or anything that worries you after nine at nig" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Message thread</h1>

	<section>
		<h2>Default, read by Staff: the Practice's side at the right</h2>
		<MessageThread timeZone="America/New_York"
			ownSide="staff"
			landsOnNewest={false}
			{messages}
			error=""
			hasMore={false}
			isLoadingOlder={false}
			{onLoadOlder}
			onSend={sendNothing}
			{onDownloadAttachment}
			attachmentPreviewURLs={{}}
			replyLabel="Message Anne-Marie"
		/>
	</section>

	<section>
		<h2>A thread of real length</h2>
		<MessageThread timeZone="America/New_York"
			ownSide="staff"
			landsOnNewest={false}
			messages={long}
			error=""
			hasMore={false}
			isLoadingOlder={false}
			{onLoadOlder}
			onSend={sendNothing}
			{onDownloadAttachment}
			attachmentPreviewURLs={{}}
			replyLabel="Message Camille"
		/>
	</section>

	<section>
		<h2>Read by the Client, with an inline image preview</h2>
		<MessageThread timeZone="America/New_York"
			ownSide="client"
			landsOnNewest={false}
			{messages}
			error=""
			hasMore={false}
			isLoadingOlder={false}
			{onLoadOlder}
			onSend={sendNothing}
			{onDownloadAttachment}
			readerSenderType="client"
			showsFaces
			attachmentPreviewURLs={{ m2: previewImage }}
			sentConfirmation="Message sent to Highland Midwifery and Doula Group of the Finger Lakes. A reply will show here. Do not rely on messages for anything urgent."
		/>
	</section>

	<section>
		<h2>Read by the Client, with the Practice's number for urgent calls</h2>
		<MessageThread {...noMessages} ownSide="client" {messages} aboveReply={urgentCall} />
	</section>

	<section>
		<h2>Earlier Messages</h2>
		<MessageThread timeZone="America/New_York"
			ownSide="staff"
			landsOnNewest={false}
			{messages}
			error=""
			hasMore={true}
			isLoadingOlder={false}
			{onLoadOlder}
			earlierLabel="Show earlier Messages"
			onSend={sendNothing}
			{onDownloadAttachment}
			attachmentPreviewURLs={{}}
		/>
	</section>

	<section>
		<h2>Error</h2>
		<MessageThread timeZone="America/New_York"
			ownSide="staff"
			landsOnNewest={false}
			{messages}
			error="We could not load the rest of this conversation. Check your connection and try again."
			hasMore={false}
			isLoadingOlder={false}
			{onLoadOlder}
			onSend={sendNothing}
			{onDownloadAttachment}
			attachmentPreviewURLs={{}}
		/>
	</section>

	<section>
		<h2>Empty, with the reply row under it</h2>
		<MessageThread {...noMessages} emptyMessage="No Messages yet." replyLabel="Message Camille" />
	</section>

	<!--
		#2004: on the Staff Engagement page a Client who cannot read a Message
		yet is told why, and no reply row is offered.
	-->
	<section>
		<h2>No message can be sent yet</h2>
		<MessageThread
			{...noMessages}
			cannotSendReason="Anne-Marie Ochieng-Whitfield reads messages in the portal, so send the portal invite first. The thread opens once Anne-Marie Ochieng-Whitfield has accepted it."
		/>
	</section>
</stack-l>
