<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import LengthFields from '#lib/components/molecules/LengthFields.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import type { heldLength } from '#lib/unsentOverlay.js';
	import { formatPlannedVisit } from '#lib/dates.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import { joinLength, LENGTH_ERROR, lengthWords, lengthFieldId, NO_LENGTH, type EngagementHours } from '#lib/hours.js';

	interface Properties {
		visit: EngagementHours['missing'][number];
		timeZone: string;
		canRecord: boolean;
		onRecord: (visitId: string, minutes: number) => Promise<void>;
		/**
		The length this device holds, which the hours don't count yet.
		*/
		held?: ReturnType<typeof heldLength>;
		/**
		Why the service would not have the length last typed here.
		*/
		refusal?: string;
	}

	let { visit, timeZone, canRecord, onRecord, held, refusal }: Properties = $props();

	const submission = new FormSubmission();
	let typed = $state(NO_LENGTH);
	const name = $derived(`length-${visit.visitId}`);

	const when = $derived(formatPlannedVisit({ scheduledAt: visit.at, scheduledEndAt: visit.plannedEnd }, timeZone));

	async function record(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async (): Promise<FormError[] | void> => {
			const { minutes } = joinLength(typed);
			if (minutes === undefined) return [{ message: LENGTH_ERROR }];
			await onRecord(visit.visitId, minutes);
		}, orThrownMessage);
		if (submission.errors.length > 0) document.querySelector<HTMLElement>(`#${CSS.escape(lengthFieldId(name))}`)?.focus();
	}
</script>

{#snippet length()}
	<!-- stacked-form:ignore: one length and its Save on one line. -->
	<form onsubmit={record} novalidate {@attach keepsTyped(() => `visit-length:${visit.visitId}`)}>
		<LengthFields {name} legend="How long it lasted" parts={typed} error={submission.errors[0]?.message ?? refusal} onChange={(parts) => (typed = parts)} />
		<Button label="Save" ariaLabel="Save the length, {when}" type="submit" loading={submission.isSubmitting} />
	</form>
{/snippet}

{#snippet choose()}
	<Link href={resolve('/practices/[practiceId]/not-sent', { practiceId: page.params.practiceId! })} label="Choose what to do" />
{/snippet}

{#if held}
	<StatusCard
		hue="neutral"
		icon="clock"
		status={held.unsent === 'unsettled' ? 'Not sent' : held.unsent === 'waiting' ? 'Not sent yet' : 'Length saved'}
		title={when}
		figure={lengthWords(held.minutes)}
		foot={held.unsent === 'unsettled' ? choose : undefined}
	>
		<span>{visit.name}</span>
	</StatusCard>
{:else}
	<StatusCard hue="warning" icon="clock" status="No length recorded" title={when} foot={canRecord ? length : undefined}>
		<span>{visit.name}</span>
	</StatusCard>
{/if}

<style>
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
	}
</style>
