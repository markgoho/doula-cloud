<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Field, Instance } from '#lib/planInstance.js';
	import type { FieldValue } from '#lib/intakeDraft.svelte.js';
	import { stampText } from '#lib/stamp.js';
	import type { RefusalError } from '#lib/formErrors.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import CarePlanBriefing from './CarePlanBriefing.svelte';

	interface Properties {
		instance: Instance | undefined;
		isLoaded: boolean;
		isLoadFailed: boolean;
		error: string;
		isBusy: boolean;
		clientName: string;
		timeZone: string;
		isClientErased: boolean;
		erasedBecause: (consequence: string) => string | undefined;
		loadFailure: Snippet<[string, () => void]>;
		onRetry: () => void;
		onStart: () => void;
		/**
		True once saved; false for a refusal whose words are in `error`; or the `RefusalError`, which also carries the status and the fields the BFF named.
		*/
		onSaveAnswer: (field: Field, value: FieldValue) => Promise<boolean | RefusalError>;
		onDismiss: () => void;
	}

	let {
		instance,
		isLoaded,
		isLoadFailed,
		error,
		isBusy,
		clientName,
		timeZone,
		isClientErased,
		erasedBecause,
		loadFailure,
		onRetry,
		onStart,
		onSaveAnswer,
		onDismiss
	}: Properties = $props();

	// The Care Plan's audit trail (#2104, #2133, #3032): the last save once
	// there is one, which also says the Plan was started; until then, the
	// start.
	function carePlanChangeLine(plan: Instance): string {
		if (plan.lastEdited) return `Last changed ${stampText(plan.lastEdited, timeZone)}.`;
		if (plan.started) return `Started ${stampText(plan.started, timeZone)}.`;
		return '';
	}
</script>

{#if isLoaded}
	{#if isLoadFailed && !instance}
		{@render loadFailure('the Care Plan', onRetry)}
	{:else}
		{#if error && !instance}
			<Notice variant="error" message={error} />
		{/if}
		{#if instance}
			<CarePlanBriefing
				fields={instance.fields}
				answers={instance.answers}
				{clientName}
				changeLine={carePlanChangeLine(instance)}
				onSave={onSaveAnswer}
				{onDismiss}
				{error}
				{isBusy}
			/>
		{:else}
			<EmptyState
				message={erasedBecause('the Care Plan cannot be started') ?? 'The Care Plan is not started yet.'}
				action={isClientErased ? undefined : { label: 'Start the Care Plan', onClick: onStart }}
			/>
		{/if}
	{/if}
{:else}
	<Skeleton label="Loading the Care Plan" />
{/if}
