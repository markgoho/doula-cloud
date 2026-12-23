<!--
LegiScan's credit, which its CC BY 4.0 license asks of every page that
shows its data (#3242).
-->
<script lang="ts">
	import { withUtm, type Snapshot } from '#lib/legislation.js';

	let { source }: { source: Snapshot['source'] } = $props();
</script>

<p>
	Bill data comes from <a href={withUtm(source.url)}>{source.name}</a>, under the
	<a href={source.licenseUrl}>Creative Commons Attribution 4.0</a> license. The stage labels are mine.
	Software writes the line under each bill from the bill's text, unless I've written one.
</p>
