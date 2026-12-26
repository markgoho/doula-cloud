<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { tick, type Snippet } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { formatInstant } from '#lib/dates.js';
	import { CONNECTION_PROBLEM, errorsFromCause } from '#lib/formErrors.js';
	import { takeOffDoula, takeOffWords, takenOffMessage, type EngagementSummary } from '#lib/engagementDetail.js';
	import {
		CANT_DO,
		CANT_DO_REASON_MAX,
		cantDoReasonError,
		cantDoTitle,
		keepOn,
		loadCantDo,
		sayCantDo,
		takeBackCantDo,
		type CantdoRequest,
		type CantdoState
	} from '#lib/cantDo.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';

	/*
	 * #4358: what one piece of work holds of "I can't do this one". The Doula on
	 * it says it or takes it back; an Owner or an Admin reads it and answers.
	 * The BFF decides which of those the reader is, and this draws the answer.
	 */
	interface Properties {
		practiceId: string;
		engagementId: string;
		timeZone: string;
		/**
		Whether a Doula is offered the act here. A request already made is shown either way.
		*/
		isOffered?: boolean;
		/**
		A further act beside an Owner's or an Admin's answers.
		*/
		add?: Snippet;
		/**
		The state the page read itself with, handed over once, so the first draw does not move the page.
		*/
		first?: () => CantdoState | undefined;
		/**
		The asker took the request back. Left out, the block says so itself.
		*/
		onTakenBack?: () => void | Promise<void>;
		/**
		An Owner or an Admin answered, with the words that say how, and who is on the work where that changed.
		*/
		onAnswered?: (message: string, whoIsOn?: Partial<EngagementSummary>) => void | Promise<void>;
	}

	let { practiceId, engagementId, timeZone, isOffered = true, add, first, onAnswered, onTakenBack }: Properties = $props();

	const reference = $derived({ practiceId, engagementId });
	const read = new PageRead<CantdoState>();

	$effect(() => {
		void read.load(
			async () => first?.() ?? loadCantDo(apiFetchWithSession, { practiceId, engagementId }),
			"We couldn't load this.",
			`cant-do ${practiceId} ${engagementId}`
		);
	});

	const current = $derived(read.value);
	const canAsk = $derived(isOffered && current?.canAsk);

	let isAsking = $state(false);
	let reason = $state('');
	let reasonError = $state('');
	let askError = $state('');
	let actError = $state('');
	let busy = $state('');
	let note = $state('');
	let removing = $state<CantdoRequest>();
	let removeError = $state('');
	let block = $state<HTMLElement>();

	const words = $derived(
		removing ? takeOffWords({ staffId: removing.staffId, name: removing.name, openVisits: removing.openVisits }, false) : undefined
	);

	const messageOf = (error: unknown) => errorsFromCause(error)[0].message;

	function openAsk() {
		reason = '';
		reasonError = '';
		askError = '';
		note = '';
		isAsking = true;
	}

	async function ask() {
		reasonError = cantDoReasonError(reason);
		if (reasonError) throw new Error(reasonError);
		try {
			read.set(await sayCantDo(apiFetchWithSession, reference, reason));
		} catch (error) {
			askError = messageOf(error);
			throw error;
		}
		await tick();
		setTimeout(() => block?.focus(), 0);
	}

	async function act(key: string, write: () => Promise<CantdoState>, then: () => void | Promise<void>) {
		busy = key;
		actError = '';
		note = '';
		try {
			read.set(await write());
			await then();
		} catch (error) {
			actError = messageOf(error);
		} finally {
			busy = '';
		}
	}

	const takeBack = () =>
		act('take-back', () => takeBackCantDo(apiFetchWithSession, reference), () => {
			if (onTakenBack) return onTakenBack();
			note = 'Taken back';
		});

	const keep = (request: CantdoRequest) =>
		act(request.id, () => keepOn(apiFetchWithSession, reference, request.id), () => onAnswered?.(`${request.name} is kept on`));

	async function remove() {
		const request = removing!;
		const doula = { staffId: request.staffId, name: request.name, openVisits: request.openVisits };
		let whoIsOn: Partial<EngagementSummary>;
		try {
			whoIsOn = await takeOffDoula(apiFetchWithSession, reference, request.staffId);
		} catch (error) {
			removeError = messageOf(error);
			throw error;
		}
		read.set({ ...current!, requests: current!.requests.filter((each) => each.id !== request.id) });
		await onAnswered?.(takenOffMessage(doula, false), whoIsOn);
	}
</script>

{#if read.state.status === 'failed' && read.state.message !== CONNECTION_PROBLEM}
	<Notice variant="error" message="We couldn't load this. Reload the page to try again." />
{:else if current && (canAsk || current.requests.length > 0 || note)}
	<stack-l space="var(--space-3)">
		{#if note}<Notice variant="status" message={note} isFocusedOnAppear />{/if}
		{#if actError}<Notice variant="error" message={actError} />{/if}
		{#each current.requests as request (request.id)}
			<div class="request" tabindex="-1" bind:this={block}>
				<stack-l space="var(--space-1)">
					<RecordFacts facts={[{ label: 'Request', icon: 'warning', value: cantDoTitle(request), tone: 'attention' }]} />
					{#if request.reason}<Text text={request.reason} />{/if}
					<Text text={`Asked ${formatInstant(request.createdAt, timeZone)}`} tone="muted" />
				</stack-l>
				<div class="acts">
					{#if request.isYours}
						<Button label="Take back" variant="secondary" size="sm" loading={busy === 'take-back'} onClick={takeBack} />
					{:else}
						{@render add?.()}
						{#if request.canKeepOn}
							<Button label="Keep on" variant="secondary" size="sm" loading={busy === request.id} onClick={() => keep(request)} />
						{/if}
						<Button
							label="Remove"
							ariaLabel={`Remove ${request.name}`}
							variant="secondary"
							size="sm"
							onClick={() => {
								removeError = '';
								removing = request;
							}}
						/>
					{/if}
				</div>
			</div>
		{/each}
		{#if canAsk}
			<div class="acts">
				<Button label={CANT_DO} variant="secondary" onClick={openAsk} />
			</div>
		{/if}
	</stack-l>
{/if}

{#if canAsk}
	<ConfirmDialog
		bind:open={isAsking}
		title={CANT_DO}
		consequence="You stay on until an Owner or Admin answers."
		confirmLabel={CANT_DO}
		isDestructive={false}
		error={reasonError ? undefined : askError}
		onConfirm={ask}
	>
		<div {@attach keepsTyped(() => (isAsking ? `cant-do:${engagementId}` : undefined))}>
			<LabeledField label="Reason (optional)" hint="Seen by Owners and Admins only" error={reasonError}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea
						{id}
						{describedBy}
						{invalid}
						rows={askError ? 2 : 3}
						maxLines={askError ? 2 : 3}
						maxLength={CANT_DO_REASON_MAX}
						value={reason}
						onInput={(value) => (reason = value)}
					/>
				{/snippet}
			</LabeledField>
		</div>
	</ConfirmDialog>
{/if}

{#if words}
	<ConfirmDialog
		bind:open={() => removing !== undefined, (isOpen) => void (isOpen || (removing = undefined))}
		title={words.title}
		consequence={words.consequence}
		confirmLabel={words.confirm}
		error={removeError}
		onConfirm={remove}
	/>
{/if}

<style>
	@layer components {
		.request {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
			overflow-wrap: anywhere;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
		}
	}
</style>
