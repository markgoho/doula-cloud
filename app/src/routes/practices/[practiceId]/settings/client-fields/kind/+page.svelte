<script lang="ts">
	/*
	 * This address redirects in +page.ts (#3617), so this is drawn only for
	 * the instant before the redirect lands.
	 */
	import FormPage from '#lib/components/templates/FormPage.svelte';
</script>

<FormPage title="Add a question" fieldsets={[]} read={{ status: 'loading', label: 'Opening the question' }} />
