<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>You have signed out – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="You have signed out" />
<p><Link href={resolve('/sign-in')} label="Sign in again" /></p>
