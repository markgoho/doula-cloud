<script lang="ts">
	/*
	 * The list alone, with no question open: the layout draws the list
	 * (`PlanTemplateList`, whose FormPage writes the page title), so this
	 * address adds nothing to it.
	 */
	import { page } from '#lib/appState.svelte.js';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { planLabel, planTypeFromQuery } from './planTemplatePages.js';
</script>

<PageTitle page={planLabel(planTypeFromQuery(page.url))} />
