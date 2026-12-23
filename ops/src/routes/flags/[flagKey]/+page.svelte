<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ListedPractices from '#lib/components/ListedPractices.svelte';
	import ReadScreen from '#lib/components/ReadScreen.svelte';
	import { countOf, issueLink, readFlag, type FlagView } from '#lib/flags.js';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';

	const flagKey = $derived(page.params.flagKey ?? '');
</script>

<svelte:head><title>Flag – DoulaCloud operations</title></svelte:head>

<BackLink href={resolve('/flags')} label="Back to Flags" />
<ReadScreen title="Flag" load={() => readFlag(flagKey)}>
	{#snippet children(flag: FlagView)}
		<stack-l space="var(--space-8)">
			<stack-l>
				<Heading level={1} text={flag.key} />
				<p>{flag.description}</p>
				<p>Issue <Link {...issueLink(flag.issue)} /></p>
			</stack-l>

			<stack-l>
				<Heading level={2} text="Everyone" />
				<p>{flag.onForEveryone ? 'On for everyone' : 'Off for everyone'}</p>
				<p>
					<Link
						href={resolve('/flags/[flagKey]/everyone', { flagKey })}
						label={flag.onForEveryone ? 'Turn off for everyone' : 'Turn on for everyone'}
					/>
				</p>
			</stack-l>

			<ListedPractices
				practices={flag.practices}
				empty="No Practice is listed."
				addHref={resolve('/flags/[flagKey]/practices/add', { flagKey })}
				removeHref={(practiceId) => resolve('/flags/[flagKey]/practices/[practiceId]/remove', { flagKey, practiceId })}
			/>

			<stack-l>
				<Heading level={2} text="Segments" />
				{#if flag.segments.length > 0}
					<ul class="rows" role="list">
						{#each flag.segments as segment (segment.id)}
							<li>
								<cluster-l>
									<Link href={resolve('/segments/[segmentId]', { segmentId: segment.id })} label={segment.name} />
									<span>{countOf(segment.practiceCount, 'Practice')}</span>
									<Link
										href={resolve('/flags/[flagKey]/segments/[segmentId]/remove', { flagKey, segmentId: segment.id })}
										label="Remove"
										ariaLabel="Remove {segment.name}"
									/>
								</cluster-l>
							</li>
						{/each}
					</ul>
				{:else}
					<p>No Segment is listed.</p>
				{/if}
				{#if flag.otherSegments.length > 0}
					<p><Link href={resolve('/flags/[flagKey]/segments/add', { flagKey })} label="Add a Segment" icon="plus" /></p>
				{:else if flag.segments.length === 0}
					<p><Link href={resolve('/segments/add')} label="Create a Segment" icon="plus" /></p>
				{/if}
			</stack-l>
		</stack-l>
	{/snippet}
</ReadScreen>
