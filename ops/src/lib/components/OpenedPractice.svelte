<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { lastContact } from '../dormantPractices.ts';
	import type { PracticeLists } from '../practiceLists.ts';
	import { deletionBadge, deletionDates, openFeedbackLabel, practiceGroups, practicesHref } from '../practices.ts';
	import Badge from '$ui/atoms/Badge.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import EmptyState from '$ui/molecules/EmptyState.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import FactGroups from './FactGroups.svelte';

	let { lists, practiceId }: { lists: PracticeLists; practiceId: string } = $props();

	let isSought = $state(false);

	const isIt = (row: { id: string }) => row.id === practiceId;

	const practice = $derived(lists.live.items.find((row) => isIt(row)) ?? lists.deleted.items.find((row) => isIt(row)));
	const dormant = $derived(lists.dormant.items.find((row) => isIt(row)));
	const isDeleted = $derived(practice?.deletion?.standing === 'deleted');
	const badge = $derived(practice && deletionBadge(practice));
	const feedback = $derived(practice && openFeedbackLabel(practice));
	const errors = $derived([...lists.live.errors, ...lists.deleted.errors]);

	onMount(async () => {
		const order = lists.shown === 'deleted' ? [lists.deleted, lists.live] : [lists.live, lists.deleted];
		for (const list of order) {
			await list.seek((row) => isIt(row));
			if (practice || list.errors.length > 0 || list.state.status === 'signed-out') break;
		}
		isSought = true;
	});
</script>

<BackLink href={practicesHref(lists.shown)} label="Back to Practices" />
{#if practice}
	<stack-l space="var(--space-8)">
		<stack-l>
			<Heading level={1} text={practice.name} focusOnAppearing />
			{#if practice.forTesting || practice.deletion || feedback || dormant}
				<div class="line">
					{#if practice.forTesting}<Badge label="For testing" variant="neutral" />{/if}
					{#if badge}<Badge label={badge.label} variant={badge.variant} />{/if}
					{#each deletionDates(practice) as date (date)}<span>{date}</span>{/each}
					{#if feedback}<Link href={resolve('/feedback')} label={feedback} />{/if}
					{#if dormant}<span>{lastContact(dormant)}</span>{/if}
				</div>
			{/if}
			{#if !isDeleted}
				<div class="line">
					<Link href={resolve('/practices/[practiceId]/refund', { practiceId })} label="Refund Credits" variant="pill" />
					{#if !practice.foundingGrant}
						<Link href={resolve('/practices/[practiceId]/founding-grant', { practiceId })} label="Give a founding grant" variant="pill" />
					{/if}
					<Link
						href={resolve('/practices/[practiceId]/for-testing', { practiceId })}
						label={practice.forTesting ? 'Unmark for testing' : 'Mark for testing'}
						variant="pill"
					/>
					{#if practice.forTesting && !practice.deletion}
						<Link href={resolve('/practices/[practiceId]/deletion', { practiceId })} label="Delete" variant="error" />
					{/if}
				</div>
			{/if}
		</stack-l>
		<div class="groups"><FactGroups groups={practiceGroups(practice)} /></div>
	</stack-l>
{:else if isSought}
	<ErrorSummary {errors} />
	<Heading level={1} text="Practice" />
	{#if errors.length === 0}<EmptyState message="No such Practice." />{/if}
{/if}

<style>
	@layer components {
		.line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-3);
			color: var(--color-on-surface-muted);
		}

		.groups {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
			gap: var(--space-8) var(--space-12);
		}
	}
</style>
