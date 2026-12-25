<script lang="ts">
	/*
	 * How a reader takes a document away: on paper, or as a file (#1581).
	 * Both buttons are secondary, since the page's task is reading it. The
	 * row stays off the paper itself.
	 */
	import Button from '../atoms/Button.svelte';
	import Notice from '../atoms/Notice.svelte';

	interface Properties {
		downloadLabel: string;
		isDownloading: boolean;
		/*
		Why the last download failed; empty where it did not.
		*/
		downloadError: string;
		onDownload: () => void;
	}

	let { downloadLabel, isDownloading, downloadError, onDownload }: Properties = $props();
</script>

<div class="no-print">
	<stack-l space="var(--space-related)">
		<cluster-l space="var(--space-3)">
			<Button label="Print" variant="secondary" onClick={() => print()} />
			<Button label={downloadLabel} icon="file-text" variant="secondary" loading={isDownloading} onClick={onDownload} />
		</cluster-l>
		{#if downloadError}
			<Notice variant="error" message={downloadError} />
		{/if}
	</stack-l>
</div>

<style>
	@layer components {
		@media print {
			.no-print {
				display: none;
			}
		}
	}
</style>
