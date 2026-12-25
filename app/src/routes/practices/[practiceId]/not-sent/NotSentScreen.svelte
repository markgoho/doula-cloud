<script lang="ts">
	import { actStatus } from '#lib/actStatus.svelte.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import type { UnsentWrite } from '#lib/unsentWrites.svelte.js';
	import NotSentCard from './NotSentCard.svelte';
	import { kindWords } from './notSentWords.js';

	interface Properties {
		writes: readonly UnsentWrite[];
		/**
		 * Each Client's name by Engagement, and each Visit's day, as far as they are read.
		 */
		clientNames: ReadonlyMap<string, string>;
		visitDays: ReadonlyMap<string, string>;
		/**
		 * Sends one the person has settled, and answers whether it was taken.
		 */
		onSend: (write: UnsentWrite) => Promise<boolean>;
		onDelete: (write: UnsentWrite) => Promise<void>;
	}

	let { writes, clientNames, visitDays, onSend, onDelete }: Properties = $props();

	const acted = actStatus();
	let deleting = $state.raw<UnsentWrite>();

	async function send(write: UnsentWrite) {
		acted.clear();
		if (await onSend(write)) acted.say('Saved');
	}

	async function keepTheirs(write: UnsentWrite) {
		await onDelete(write);
		acted.say('Kept what is there');
	}
</script>

<ListPage title="Not sent yet">
	{#snippet content()}
		{#if acted.message}
			<Notice variant="status" message={acted.message} isFocusedOnAppear />
		{/if}
		{#if writes.length === 0}
			<EmptyState message="Everything is sent." />
		{:else}
			<StatusCardList>
				{#each writes as write (write.id)}
					<NotSentCard
						{write}
						clientName={clientNames.get(write.engagementId)}
						visitDay={write.visitId === undefined ? undefined : visitDays.get(write.visitId)}
						timeZone={practiceTimeZone()}
						onSend={() => send(write)}
						onKeepTheirs={() => keepTheirs(write)}
						onDelete={() => (deleting = write)}
					/>
				{/each}
			</StatusCardList>
		{/if}
	{/snippet}
</ListPage>

{#if deleting}
	{@const write = deleting}
	<ConfirmDialog
		open
		title="Delete this {kindWords(write)}?"
		consequence="It is only on this device."
		confirmLabel="Delete {kindWords(write)}"
		onConfirm={async () => {
			await onDelete(write);
			deleting = undefined;
			acted.say('Deleted');
		}}
		onCancel={() => (deleting = undefined)}
	/>
{/if}
