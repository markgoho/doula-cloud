<script lang="ts">
	/*
	 * Adds one Doula to a Client's care from the Doula's own page (#3764):
	 * whose care, then the save. The write is the Engagement's own **Add a
	 * Doula** (`attachDoula`), so its rules, its Activity entry and its
	 * refusals are the ones the Engagement has.
	 */
	import { onDestroy, tick, untrack } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { CareChoice } from '#lib/careChoice.js';
	import { attachDoula } from '#lib/engagementDetail.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import { CHOICES_SHOWN, CLIENTS_FAILED, loadCareToAdd } from './memberCare.svelte.js';

	interface Properties {
		open: boolean;
		practiceId: string;
		staffId: string;
		/**
		Who is added, as the Drawer names them: a name, or "You".
		*/
		who: string;
		/**
		Runs once the Doula is on the care and the Drawer has closed.
		*/
		onAdded: () => void;
	}

	let { open = $bindable(), practiceId, staffId, who, onAdded }: Properties = $props();

	const SEARCH_ID = 'add-to-client-search';
	const SEARCH_SETTLE_MS = 250;

	let needle = $state('');
	let found = $state.raw<{ choices: CareChoice[]; hasMore: boolean }>();
	let isFailed = $state(false);
	let isSearchOffered = $state(false);
	let chosen = $state.raw<CareChoice>();
	const submission = new FormSubmission();

	$effect(() => {
		if (!open) return;
		untrack(() => {
			clearTimeout(settle);
			needle = '';
			found = undefined;
			isSearchOffered = false;
			chosen = undefined;
			submission.errors = [];
			void read('');
		});
	});

	let readCount = 0;
	async function read(name: string) {
		const mine = ++readCount;
		isFailed = false;
		try {
			const landed = await loadCareToAdd({ fetcher: apiFetchWithSession, practiceId, staffId, timeZone: practiceTimeZone(), now: new Date() }, name);
			if (mine !== readCount) return;
			found = landed;
			isSearchOffered ||= landed.hasMore;
		} catch {
			if (mine === readCount) isFailed = true;
		}
	}

	let settle: ReturnType<typeof setTimeout> | undefined;
	function search(value: string) {
		needle = value;
		clearTimeout(settle);
		settle = setTimeout(() => void read(value.trim()), SEARCH_SETTLE_MS);
	}

	onDestroy(() => clearTimeout(settle));

	async function change() {
		chosen = undefined;
		submission.errors = [];
		await tick();
		document.querySelector<HTMLElement>('#add-to-client input, #add-to-client button')?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			await attachDoula(apiFetchWithSession, { practiceId, engagementId: chosen!.engagementId }, staffId);
			open = false;
			onAdded();
		}, orThrownMessage);
	}
</script>

{#snippet person()}
	<Avatar size="md" />
{/snippet}

<Drawer bind:open heading="Add to a Client" description={who}>
	{#if open}
		{#if chosen}
			<StackedForm onSubmit={save}>
				<ErrorSummary errors={submission.errors} />
				<div class="chosen">
					{@render person()}
					<div class="who">
						<strong>{chosen.clientName}</strong>
						<span>{chosen.line}</span>
					</div>
					<Button label="Change" ariaLabel="Change which Client" variant="link" onClick={change} />
				</div>
				<cluster-l space="var(--space-3)">
					<Button type="submit" label="Add to this Client" focusOnAppearing loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={() => (open = false)} />
				</cluster-l>
			</StackedForm>
		{:else}
			<stack-l id="add-to-client" space="var(--space-4)">
				{#if isSearchOffered}
					<LabeledField id={SEARCH_ID} label="Find a Client by name">
						{#snippet children({ id, describedBy, invalid })}
							<TextInput {id} {describedBy} {invalid} pill type="search" maxlength={100} autocomplete="off" value={needle} onInput={search} />
						{/snippet}
					</LabeledField>
				{/if}
				{#if isFailed}
					<ReadFailure message={CLIENTS_FAILED} onRetry={() => read(needle.trim())} />
				{:else if !found}
					<Skeleton variant="entry" lines={4} label="Loading Clients" />
				{:else if found.choices.length === 0}
					<div role="status"><EmptyState message={needle.trim() ? 'No other Clients in care match' : 'No other Clients in care'} /></div>
				{:else}
					<ul class="choices">
						{#each found.choices as choice (choice.engagementId)}
							<li><ListRow name={choice.clientName} status={choice.line} lead={person} onClick={() => (chosen = choice)} /></li>
						{/each}
					</ul>
					{#if found.hasMore}
						<Text text="First {CHOICES_SHOWN} shown" tone="muted" />
					{/if}
				{/if}
			</stack-l>
		{/if}
	{/if}
</Drawer>

<style>
	@layer components {
		.choices {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.chosen {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-4);
		}

		.who {
			display: flex;
			flex-direction: column;
			min-inline-size: 0;
		}

		.who strong {
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		.who span {
			color: var(--color-on-surface-muted);
		}
	}
</style>
