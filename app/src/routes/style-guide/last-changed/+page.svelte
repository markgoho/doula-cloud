<script lang="ts">
	import { resolve } from '$app/paths';
	import LastChanged from '#lib/components/molecules/LastChanged.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Last changed</h1>

	<LastChanged
		by="Marguerite Ashworth-Delacroix-Whitfield"
		at="2026-12-20T15:00:00Z"
		timeZone="America/New_York"
		href={resolve('/style-guide')}
	/>
</stack-l>
