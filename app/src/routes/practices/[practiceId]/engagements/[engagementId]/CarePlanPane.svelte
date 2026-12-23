<script lang="ts">
	import type { Instance } from '#lib/planInstance.js';
	import { stampText } from '#lib/stamp.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import CarePlanBriefing from './CarePlanBriefing.svelte';
	import type { Properties } from './CarePlanPane.types.js';

	let { section, clientName, timeZone, isClientErased, erasedBecause, loadFailure }: Properties = $props();

	const instance = $derived(section.instance);

	// The Care Plan's audit trail (#2104, #2133, #3032): the last save once
	// there is one, which also says the Plan was started; until then, the
	// start.
	function carePlanChangeLine(plan: Instance): string {
		if (plan.lastEdited) return `Last changed ${stampText(plan.lastEdited, timeZone)}.`;
		if (plan.started) return `Started ${stampText(plan.started, timeZone)}.`;
		return '';
	}
</script>

{#if section.isRead}
	{#if section.isUnread}
		{@render loadFailure('the Care Plan', () => section.load())}
	{:else}
		{#if section.error && !instance}
			<Notice variant="error" message={section.error} />
		{/if}
		{#if instance}
			<CarePlanBriefing
				fields={instance.fields}
				answers={instance.answers}
				{clientName}
				changeLine={carePlanChangeLine(instance)}
				draft={section.draft}
				conflicts={section.conflicts}
				onOpen={section.openAnswer}
				onChange={section.changeAnswer}
				onUseSaved={section.useSaved}
				onSave={section.saveAnswer}
				onDismiss={section.closeAnswer}
				error={section.error}
				isBusy={section.isBusy}
			/>
		{:else}
			<EmptyState
				message={erasedBecause('the Care Plan cannot be started') ?? 'The Care Plan is not started yet.'}
				action={isClientErased ? undefined : { label: 'Start the Care Plan', onClick: section.start }}
			/>
		{/if}
	{/if}
{:else}
	<Skeleton label="Loading the Care Plan" />
{/if}
