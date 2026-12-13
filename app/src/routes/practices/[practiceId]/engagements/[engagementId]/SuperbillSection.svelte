<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { BlobDownload, fetchBlob } from '#lib/blobDownload.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { loadSuperbills, refusalText, superbillsPath, type SuperbillList, type SuperbillStatus, type SuperbillSummary } from './superbills/superbill.js';

	interface Properties {
		practiceId: string;
		engagementId: string;
	}

	let { practiceId, engagementId }: Properties = $props();

	const read = new PageRead<SuperbillList>();
	const list = $derived(read.value);
	let isStarting = $state(false);
	let error = $state('');

	const STATUS_WORDS: Record<SuperbillStatus, string> = { draft: 'Draft', issued: 'Issued', voided: 'Voided' };

	onMount(() => read.load(() => loadSuperbills(practiceId, engagementId), 'We could not load the Superbills.'));

	const prepareHref = (superbillId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]', { practiceId, engagementId, superbillId });

	const pdf = new BlobDownload();

	const download = (item: SuperbillSummary) =>
		pdf.start(
			() => fetchBlob(apiFetchWithSession, `${superbillsPath(practiceId, engagementId)}/${item.superbillId}/pdf`),
			`superbill-${item.reference}.pdf`,
			'We could not download the Superbill.'
		);

	async function start() {
		if (isStarting) return;
		isStarting = true;
		error = '';
		try {
			const response = await apiFetchWithSession(superbillsPath(practiceId, engagementId), { method: 'POST' });
			if (!response.ok) {
				error = await refusalText(response);
				return;
			}
			const draft = (await response.json()) as { superbillId: string };
			await goto(prepareHref(draft.superbillId));
		} finally {
			isStarting = false;
		}
	}
</script>

<stack-l space="var(--space-3)">
	<Heading level={3} text="Superbills" />
	{#if read.state.status === 'loading'}
		<Skeleton label="Loading the Superbills" />
	{:else if read.state.status === 'failed'}
		<Notice variant="error" message={read.state.message} />
	{:else if list}
		{#if list.items.length === 0}
			<Text text="No Superbill yet." />
		{:else}
			<ul class="superbills">
				{#each list.items as item (item.superbillId)}
					<li>
						<span class="what">{item.reference ?? 'Superbill'}, {STATUS_WORDS[item.status]}</span>
						<span>{item.lineCount} {item.lineCount === 1 ? 'line' : 'lines'}, {formatMoney(item.totalCents, 'usd')}</span>
						{#if item.status === 'draft'}
							<Link href={prepareHref(item.superbillId)} label="Prepare" />
						{:else if item.status === 'issued'}
							<div><Button label="Download PDF" variant="secondary" onClick={() => download(item)} loading={pdf.isBusy} /></div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if error}
			<Notice variant="error" message={error} />
		{/if}
		{#if pdf.error}
			<Notice variant="error" message={pdf.error} />
		{/if}
		<div><Button label="Start a Superbill" variant="secondary" onClick={start} loading={isStarting} /></div>
	{/if}
</stack-l>

<style>
	@layer components {
		.superbills {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.superbills li {
			display: grid;
			gap: var(--space-1);
			overflow-wrap: anywhere;
		}

		.what {
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
