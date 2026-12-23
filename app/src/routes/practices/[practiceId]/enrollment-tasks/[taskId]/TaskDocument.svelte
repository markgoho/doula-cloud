<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { downloadTaskDocument } from '#lib/enrollmentTasks.js';
	import Button from '#lib/components/atoms/Button.svelte';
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

<Button variant="secondary" label={`Download ${label}`} loading={download.isBusy} onClick={save} />
{#if download.error}
	<Notice variant="error" message={download.error} />
{/if}
