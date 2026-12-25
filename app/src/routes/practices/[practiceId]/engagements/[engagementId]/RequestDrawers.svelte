<script lang="ts">
	/*
	 * The two drawers that answer a Visit request on the Client's page
	 * (#3687). They stay mounted when the request leaves the page's list, so
	 * a reply someone was typing, or a Visit someone was adding, is not lost
	 * when another person answers first.
	 */
	import { zoneNote, readerTimeZone } from '#lib/zonedTime.js';
	import type { StaffVisitRequest } from '#lib/staffVisitRequest.js';
	import AddVisitDrawer from '#lib/components/organisms/AddVisitDrawer.svelte';
	import ReplyToRequestDrawer from '#lib/components/organisms/ReplyToRequestDrawer.svelte';

	interface Properties {
		practiceId: string;
		callerStaffId: string;
		canName: boolean;
		doesCallerJoin: boolean;
		canAdd: boolean;
		timeZone: string;
		answering: StaffVisitRequest | undefined;
		isAddOpen: boolean;
		replying: StaffVisitRequest | undefined;
		isReplyOpen: boolean;
		onAdded: (added: { isClientEmailed: boolean }) => void | Promise<void>;
		onReplied: (sent: { message: unknown; closed: boolean; isKept: boolean }) => void | Promise<void>;
		onMovedOn: () => void | Promise<void>;
	}

	let {
		practiceId,
		callerStaffId,
		canName,
		doesCallerJoin,
		canAdd,
		timeZone,
		answering,
		isAddOpen = $bindable(),
		replying,
		isReplyOpen = $bindable(),
		onAdded,
		onReplied,
		onMovedOn
	}: Properties = $props();

	const now = $derived.by(() => {
		void isAddOpen;
		return new Date();
	});
	const zoneHint = $derived(zoneNote(timeZone, readerTimeZone(), now));
</script>

{#if canAdd}
	<AddVisitDrawer
		bind:open={isAddOpen}
		{practiceId}
		{callerStaffId}
		{canName}
		{doesCallerJoin}
		{timeZone}
		{now}
		{zoneHint}
		day=""
		request={answering}
		onRequestMovedOn={onMovedOn}
		{onAdded}
	/>
{/if}

<ReplyToRequestDrawer bind:open={isReplyOpen} {practiceId} request={replying} {onMovedOn} onSent={onReplied} />
