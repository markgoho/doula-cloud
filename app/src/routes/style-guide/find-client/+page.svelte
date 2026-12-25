<script lang="ts">
	import FindClient from '#lib/components/organisms/FindClient.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Find a Client</h1>

	<section>
		<h2>In the side menu, and above the page on a phone</h2>
		<p>
			A name lists the Clients found, over the page. A word after the name opens that part of the
			Client's page: "millie visits".
		</p>
		<FindClient practiceId="practice" timeZone="America/New_York" addHref="#add" />
	</section>
</stack-l>
