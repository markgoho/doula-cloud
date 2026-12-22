<script lang="ts">
	/*
	 * The clearinghouse's tasks that need a person (#3470, spec #3461): on
	 * Claims every task the Practice has, on a doula's own account the
	 * ones that are hers. Each opens its own page, which holds the
	 * clearinghouse's instructions, the form and the upload. The BFF answers
	 * only what the caller may read, so the screen draws no gate of its own.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { loadAllTasks, loadTasksOf, taskNeeds, type EnrollmentTask } from '#lib/enrollmentTasks.js';
	import { transactionLabel, type TransactionType } from '#lib/payerEnrollments.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	interface Properties {
		practiceId: string;
		timezone: string;
		/**
		 * Whose tasks to list. Unset lists the Practice's, in the Claims panel under Settings.
		 */
		staffId?: string;
	}

	let { practiceId, timezone, staffId }: Properties = $props();

	let tasks = $state<EnrollmentTask[] | undefined>();
	let error = $state('');

	onMount(async () => {
		try {
			tasks = staffId
				? await loadTasksOf(apiFetchWithSession, practiceId, staffId)
				: await loadAllTasks(apiFetchWithSession, practiceId);
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to load tasks';
		}
	});

	const title = (task: EnrollmentTask) =>
		`${task.payerName}: ${transactionLabel(task.transactionType as TransactionType)}`;

	function describe(task: EnrollmentTask): string {
		if (task.isComplete) return `Done ${formatInstant(task.completedAt, timezone)}`;
		const parts = [taskNeeds(task)];
		if (!staffId && task.assignedTo) parts.push(`on ${task.assignedTo.name}`);
		if (task.assignedAt) parts.push(`since ${formatInstant(task.assignedAt, timezone)}`);
		return parts.join(' ');
	}
</script>

<stack-l space="var(--space-related)">
	{#if staffId}
		<Heading level={2} variant="section" text="Your enrollment tasks" />
	{:else}
		<Heading level={3} variant="card" text="Enrollment tasks" />
	{/if}
	{#if error}
		<Notice variant="error" message={error} />
	{:else if tasks}
		{#each tasks as task (task.id)}
			<stack-l space="var(--space-related)">
				<Link
					href={resolve('/practices/[practiceId]/enrollment-tasks/[taskId]', { practiceId, taskId: task.id })}
					label={title(task)}
				/>
				<Text text={describe(task)} tone="muted" />
			</stack-l>
		{:else}
			<Text text="No tasks waiting" />
		{/each}
	{:else}
		<Text text="Loading tasks" />
	{/if}
</stack-l>
