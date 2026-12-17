<script lang="ts">
	/*
	 * Settings with nothing chosen (#3617): beside the list, the panel opens
	 * on the first setting the person is shown, so it is never empty. On a
	 * narrow screen the list is the page and this panel is not drawn.
	 */
	import { page } from '#lib/appState.svelte.js';
	import type { PracticeSession } from '../+layout.js';
	import NamePage from './name/+page.svelte';
	import PlanTemplateList from './plan-templates/PlanTemplateList.svelte';
	import RequestLinkPage from './request-link/+page.svelte';
	import { settingGroups } from './settingsList.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const first = $derived(settingGroups(page.params.practiceId!, session)[0]?.rows[0]?.key);
</script>

{#if first === 'name'}
	<NamePage />
{:else if first === 'requestLink'}
	<RequestLinkPage />
{:else}
	<PlanTemplateList />
{/if}
