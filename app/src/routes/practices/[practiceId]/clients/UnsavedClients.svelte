<script lang="ts">
	/*
	 * The reader's own Add a Client forms that are not saved yet (#1715), above
	 * the Clients list: the brief's Zeigarnik row, "visible somewhere as
	 * unfinished rather than silently absent", still and never animated.
	 */
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { DRAFT_QUERY, discardClientDraft, type ClientDraft } from '#lib/clientDrafts.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import { formatSavedAt } from '#lib/dates.js';
	import { failedAs } from '#lib/formErrors.js';
	import { basePath } from './new/intake.js';

	interface Properties {
		practiceId: string;
		drafts: readonly ClientDraft[];
		timeZone: string;
	}

	let { practiceId, drafts, timeZone }: Properties = $props();

	const acted = actStatus();
	let discarded = $state<string[]>([]);
	let discarding = $state.raw<ClientDraft>();
	let problem = $state<string>();
	const shown = $derived(drafts.filter(({ id }) => !discarded.includes(id)));

	function nameOf({ givenName, familyName, preferredName, requestName, email, phone }: ClientDraft): string {
		const name = `${givenName.trim() || preferredName.trim()} ${familyName.trim()}`.trim();
		return name || [requestName, email, phone].find((value) => value?.trim()) || 'No name yet';
	}

	async function discard() {
		if (!discarding) return;
		problem = undefined;
		try {
			await discardClientDraft(apiFetchWithSession, practiceId, discarding.id);
		} catch (error) {
			problem = failedAs(error, "We couldn't discard the draft. Try again.").message;
			throw error;
		}
		discarded = [...discarded, discarding.id];
		acted.say('Draft discarded');
	}
</script>

{#if acted.message}
	<Notice variant="status" message={acted.message} isFocusedOnAppear />
{/if}
{#if shown.length > 0}
	<section aria-labelledby="unsaved-clients"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="section" id="unsaved-clients" text="Not saved yet" />
			<StatusCardList>
				{#each shown as draft (draft.id)}
					<StatusCard
						hue="neutral"
						icon="pencil-simple"
						status="Draft"
						day="started {formatSavedAt(Date.parse(draft.startedAt), timeZone)}"
						title={nameOf(draft)}
						href="{basePath(practiceId)}/name?{DRAFT_QUERY}={draft.id}"
					>
						{#snippet foot()}
							<Button label="Discard" ariaLabel="Discard the draft: {nameOf(draft)}" variant="secondary" onClick={() => (discarding = draft)} />
						{/snippet}
					</StatusCard>
				{/each}
			</StatusCardList>
		</stack-l>
	</section>
{/if}

<ConfirmDialog
	bind:open={() => discarding !== undefined, (isOpen) => { if (!isOpen) discarding = undefined; }}
	title="Discard this draft?"
	consequence="What was typed is deleted. No Client is added."
	confirmLabel="Discard"
	error={problem}
	onConfirm={discard}
/>
