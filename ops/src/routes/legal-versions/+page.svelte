<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { readLegalVersions, type LegalVersion } from '#lib/legalVersions.js';
	import { newYorkDay } from '#lib/dates.js';
	import { longDate } from '#lib/dates.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const read = new CheckRead<LegalVersion[]>(() => goto(resolve('/sign-in')));
	const versions = $derived(read.value);

	onMount(() => read.load(() => readLegalVersions()));
</script>

<svelte:head><title>Legal versions – DoulaCloud operations</title></svelte:head>

<ErrorSummary errors={read.errors} />

<Heading level={1} text="Legal versions" />
<p class="sub">
	Each version of the Terms of Service and the Privacy Policy in the history, newest first. A version is written into
	the history and onto the site first, then published here.
</p>

{#if versions}
	<ul class="rows" role="list">
		{#each versions as version (`${version.document} ${version.version}`)}
			<li>
				<stack-l>
					<Heading level={2} variant="card" text="{version.documentName}, takes effect {longDate(version.version)}" />
					<p>{version.change}</p>
					{#if version.publishedAt}
						<p>Published on {newYorkDay(version.publishedAt)}.</p>
					{:else}
						<p>
							<Link
								href={resolve('/legal-versions/[document]/[version]', { document: version.document, version: version.version })}
								label="Check and publish"
								ariaLabel="Check and publish the {version.documentName} that takes effect {longDate(version.version)}"
							/>
						</p>
					{/if}
				</stack-l>
			</li>
		{/each}
	</ul>
{/if}
