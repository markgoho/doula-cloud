<script lang="ts">
	import PrintAndDownload from '#lib/components/molecules/PrintAndDownload.svelte';

	const noop = () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>Print and download</h1>

	<section>
		<h2>Default</h2>
		<PrintAndDownload downloadLabel="Download Birth Plan (PDF)" isDownloading={false} downloadError="" onDownload={noop} />
	</section>

	<section>
		<h2>Downloading</h2>
		<PrintAndDownload downloadLabel="Download Birth Plan (PDF)" isDownloading downloadError="" onDownload={noop} />
	</section>

	<section>
		<h2>After a download that failed</h2>
		<PrintAndDownload
			downloadLabel="Download Birth Plan (PDF)"
			isDownloading={false}
			downloadError="The Birth Plan could not be downloaded. Check your connection, then try again."
			onDownload={noop}
		/>
	</section>
</stack-l>
