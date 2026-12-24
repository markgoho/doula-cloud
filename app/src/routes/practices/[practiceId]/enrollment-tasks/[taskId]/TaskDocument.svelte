<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { downloadTaskDocument } from '#lib/enrollmentTasks.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		practiceId: string;
		taskId: string;
		documentId: string;
		label: string;
	}

	let { practiceId, taskId, documentId, label }: Properties = $props();

	const download = new BlobDownload();

	const save = () =>
		download.start(
			() => downloadTaskDocument(apiFetchWithSession, practiceId, taskId, documentId),
			`${label}.pdf`,
			`Failed to download ${label}`
		);
</script>

<stack-l space="var(--space-2)">
	<Text text={label} />
<div><Button variant="secondary" label="Download" ariaLabel={`Download ${label}`} loading={download.isBusy} onClick={save} /></div>
</stack-l>
{#if download.error}
	<Notice variant="error" message={download.error} />
{/if}
