<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Details from '$ui/atoms/Details.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { groupLegalVersions, readLegalVersions, type LegalVersion } from '#lib/legalVersions.js';
	import { newYorkDay } from '#lib/dates.js';
	import { longDate } from '#lib/dates.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const read = new CheckRead<LegalVersion[]>(() => goto(resolve('/sign-in')));
	const versions = $derived(read.value);
	const groups = $derived(versions && groupLegalVersions(versions, new Date().toISOString().slice(0, 10)));

	onMount(() => read.load(() => readLegalVersions()));
</script>

<svelte:head><title>Legal versions – DoulaCloud operations</title></svelte:head>

<ErrorSummary errors={read.errors} />

<Heading level={1} text="Legal versions" />
<p class="sub">
	The version of each document in effect, then any version that takes effect later. A version takes effect on its
	date; publishing one that has not started yet is what emails Owners about a material change.
</p>

{#snippet row(version: LegalVersion, canPublish: boolean)}
	<li>
		<stack-l>
			<Heading level={3} variant="card" text="{version.documentName}, takes effect {longDate(version.version)}" />
			<p>{version.change}</p>
			{#if version.publishedAt}
				<p>Published on {newYorkDay(version.publishedAt)}.</p>
			{:else if canPublish}
				<p>
					Not published.
					<Link
						href={resolve('/legal-versions/[document]/[version]', { document: version.document, version: version.version })}
						label="Check and publish"
						ariaLabel="Check and publish the {version.documentName} that takes effect {longDate(version.version)}"
					/>
				</p>
			{/if}
		</stack-l>
	</li>
{/snippet}

{#snippet rows(list: LegalVersion[], canPublish: boolean)}
	<ul class="rows" role="list">
		{#each list as version (`${version.document} ${version.version}`)}
			{@render row(version, canPublish)}
		{/each}
	</ul>
{/snippet}

{#if groups}
	<stack-l>
		{#if groups.inEffect.length > 0}
			<Heading level={2} text="In effect" />
			{@render rows(groups.inEffect, false)}
		{/if}
		{#if groups.coming.length > 0}
			<Heading level={2} text="Takes effect later" />
			{@render rows(groups.coming, true)}
		{/if}
		{#if groups.earlier.length > 0}
			<Details summary="Earlier versions ({groups.earlier.length})">
				{@render rows(groups.earlier, false)}
			</Details>
		{/if}
	</stack-l>
{/if}
