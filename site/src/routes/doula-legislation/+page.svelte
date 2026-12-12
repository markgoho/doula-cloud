<script lang="ts">
	import { hubPage } from '#lib/legislation.js';
	import { legislation, snapshot } from './data.js';
	import Hub from './Hub.svelte';
</script>

<Hub page={hubPage(snapshot)} {snapshot} {legislation} />
