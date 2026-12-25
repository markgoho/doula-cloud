<script lang="ts">
	import HelpPage from '#lib/help/HelpPage.svelte';

	let { data } = $props();
</script>

<HelpPage page={data.page} />
