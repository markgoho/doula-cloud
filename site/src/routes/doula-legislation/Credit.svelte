<!--
LegiScan's credit, which its CC BY 4.0 license asks of every page that
shows its data (#3242).
-->
<script lang="ts">
	import type { Snapshot } from '#lib/legislation.js';

	let { source }: { source: Snapshot['source'] } = $props();
</script>

<p>
	The bills, their stages and their actions come from <a href={source.url}>{source.name}</a>, used under
	the <a href={source.licenseUrl}>Creative Commons Attribution 4.0</a> license. The notes under a few bills
	are mine, read from the bill's own text.
</p>
