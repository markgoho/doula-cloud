<script lang="ts">
	import { legislation, snapshot } from './data.js';
	import Hub from './Hub.svelte';
	import page from './search.js';
</script>

<Hub {page} {snapshot} {legislation} />
