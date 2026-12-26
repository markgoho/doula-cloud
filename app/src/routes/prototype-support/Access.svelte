<script lang="ts">
	// PROTOTYPE (#2435): Settings, Support access, as an Owner. One page in three states.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { historyEntries } from '#lib/historyEntries.js';
	import { ENDS, opened, ZONE } from './world.js';

	let { step, isInitials, onGive, onEnd }: { step: 'off' | 'on' | 'ended'; isInitials: boolean; onGive: () => void; onEnd: () => void } = $props();

	const terms = $derived([
		{ label: 'Can see', value: `Your Practice's screens, with ${isInitials ? "each Client's initials" : "each Client's name"}` },
		{ label: 'Hidden', value: `${isInitials ? 'Client names, contact' : 'Contact'} details, insurance details, messages, notes, plan answers, contract terms and files` },
		{ label: 'Can change', value: 'Nothing' },
		{ label: 'Ends', value: step === 'on' ? ENDS : 'After 3 days, or when an Owner ends it' }
	]);
	const entries = $derived(step === 'ended' ? opened : opened.slice(-1));
</script>

{#snippet intro()}<Text text="Let DoulaCloud look at your Practice to help you with a problem." />{/snippet}
{#snippet notices()}
	{#if step === 'on'}<Notice variant="status" message="Support access is on." />{/if}
	{#if step === 'ended'}<Notice variant="status" message="Support access ended." />{/if}
{/snippet}
{#snippet facts()}<SummaryList rows={terms} isWide />{/snippet}
{#snippet act()}
	<FormActions>
		{#if step === 'on'}<Button label="End access" variant="secondary" onClick={onEnd} />{:else}<Button label="Give access for 3 days" onClick={onGive} />{/if}
	</FormActions>
{/snippet}
{#snippet history()}
	<section>
		<Heading level={2} variant="card" text="History" />
		{#if step === 'off'}<EmptyState message="No support access yet" />{:else}
			<ActivityDays timeZone={ZONE} entries={historyEntries(entries, ZONE)} more={{ hasMore: false, isLoading: false, error: '', onLoadMore: () => {} }} />
		{/if}
	</section>
{/snippet}

<div class="up"><BackLink href="#/settings" label="All Settings" /></div>
<div class="setting">
	<FormPage title="Support access" {intro} fieldsets={[{ content: notices }, { content: facts }, { content: act }, { content: history }]} />
</div>

<style>
	.up { padding: var(--page-top, var(--space-8)) var(--page-gutter) 0; }
	.setting { --page-top: var(--space-4); min-inline-size: 0; }
	section { display: grid; gap: var(--space-4); }
</style>
