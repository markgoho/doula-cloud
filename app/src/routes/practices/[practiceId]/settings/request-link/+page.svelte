<script lang="ts">
	/*
	 * Where an Owner or an Admin turns the Practice's request link on and off (#3174,
	 * ADR-0070). The link is the public page at doula.cloud/p/<slug>/request
	 * that a Practice puts on her own website. It is off until one of them turns
	 * it on, and this screen only sets that: accepting a request and serving
	 * the page are other screens' work.
	 *
	 * The switch acts at once, so it is a switch (ADR-0057) and not a form
	 * with a Save. The BFF refuses a Doula the read, so nobody without the
	 * switch reaches this screen.
	 *
	 * The link and the snippet are drawn only once the page is live, as the
	 * BFF sends them only then: an address nothing has confirmed is a broken
	 * promise. Until then the state says what is true, and "Check again" asks
	 * for it afresh.
	 *
	 * The reason the link exists is said on the screen (ADR-0047's test): the
	 * page ends with a link to DoulaCloud, which is what the Practice's
	 * website gives back.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { loadRequestLink, setRequestLink, shownState, type RequestLink } from '#lib/requestLink.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);

	const linkRead = new PageRead<RequestLink>();
	const link = $derived(linkRead.value);
	const LOAD_FAILURE = "We couldn't load the request link.";
	let toggleError = $state('');
	let successNotice = $state('');
	let isSubmitting = $state(false);

	onMount(async () => {
		await linkRead.load(readLink, LOAD_FAILURE);
	});

	function readLink(): Promise<RequestLink> {
		return loadRequestLink(apiFetchWithSession, page.params.practiceId!);
	}

	function toggledNotice(isEnabled: boolean, isForTesting: boolean): string {
		if (isForTesting) return `Your request link is ${isEnabled ? 'on' : 'off'}.`;
		if (isEnabled) {
			return "Your request link is on. We'll show it as live here once we've loaded the page.";
		}
		return 'Your request link is off. The page will come down soon.';
	}

	async function handleToggle(isEnabled: boolean) {
		toggleError = '';
		successNotice = '';
		isSubmitting = true;
		try {
			const saved = await setRequestLink(apiFetchWithSession, page.params.practiceId!, isEnabled);
			linkRead.set(saved);
			successNotice = toggledNotice(isEnabled, saved.forTesting);
		} catch (error_) {
			toggleError = error_ instanceof Error ? error_.message : "We couldn't save this setting. Try again.";
		} finally {
			isSubmitting = false;
		}
	}

	async function handleCheckAgain() {
		successNotice = '';
		await linkRead.refresh(readLink, LOAD_FAILURE);
	}

	function stateValue(read: RequestLink): string {
		switch (shownState(read)) {
			case 'off': {
				return 'Off';
			}
			case 'unpublished': {
				return 'On, not published';
			}
			case 'live': {
				return 'On and live';
			}
			case 'failed': {
				return "On, but your page couldn't be loaded";
			}
			default: {
				return 'On, being published';
			}
		}
	}

	const rows = $derived.by((): SummaryListRow[] =>
		link && shownState(link) === 'live'
			? [
					{ label: 'Your link', value: link.linkUrl },
					{ label: 'To paste on your website', value: link.snippet }
				]
			: []
	);

	const shown = $derived(link ? shownState(link) : undefined);
	const isUnconfirmed = $derived(shown === 'pending' || shown === 'failed');
</script>


{#snippet notices()}
	{#if successNotice}
		<Notice variant="status" message={successNotice} />
	{/if}
	{#if toggleError}
		<Notice variant="error" message={toggleError} />
	{/if}
	{#if linkRead.refreshError}
		<Notice variant="error" message={linkRead.refreshError} />
	{/if}
	{#if link && shownState(link) === 'failed'}
		<Notice
			variant="error"
			message={`We couldn't load your page: ${link.pageCheckDetail}. Turn the link off and on again to try once more.`}
		/>
	{/if}
{/snippet}

{#snippet switchField()}
	<cluster-l space="var(--space-3)" align="center">
		<LabeledField label="Request link" orientation="inline" isLabelHidden>
			{#snippet children(control)}
				<Checkbox
					variant="toggle"
					checked={link!.enabled}
					onChange={handleToggle}
					disabled={isSubmitting}
					{...control}
				/>
			{/snippet}
		</LabeledField>
		<Badge label={stateValue(link!)} variant={shown === 'live' ? 'success' : 'neutral'} />
	</cluster-l>
{/snippet}

{#snippet status()}
	{#if rows.length > 0}
		<SummaryList {rows}>
			{#snippet value(row)}
				{#if row.label === 'Your link'}
					<span class="address"><Link href={row.value} label={row.value} /></span>
				{:else}
					<code class="address">{row.value}</code>
				{/if}
			{/snippet}
		</SummaryList>
		<Text text="The page has a small link to DoulaCloud at the bottom." tone="muted" />
	{/if}
	{#if link?.forTesting}
		<Text
			text="This Practice is for testing, so your request page isn't published on doula.cloud. Requests sent to the API still arrive."
		/>
	{:else if link?.state === 'pending'}
		<Text
			text="Being published. This usually takes a few minutes. We'll show it as live here once we've loaded it."
		/>
	{/if}
	{#if isUnconfirmed}
		<Button variant="secondary" label="Check again" onClick={handleCheckAgain} />
	{/if}
{/snippet}

{#snippet changedBy()}
	{#if link?.updatedAt}
		<Text
			step="meta"
			tone="muted"
			text={`Last changed by ${link.updatedBy} on ${formatInstant(link.updatedAt, session.timezone)}`}
		/>
	{/if}
{/snippet}

{#snippet help()}
	<SettingHelp
		href={settingHelpHref('request-link', session)}
		name="the request link"
		text="This is a page where someone who isn't a Client yet can ask you to get in touch. Put the link on your website or in your Instagram bio. Requests show up on your Overview, and Owners and Admins get an email."
	/>
{/snippet}

<FormPage
	title="Request link"
	{help}
	fieldsets={[
		{ content: notices },
		{ content: switchField },
		{ content: status },
		{ content: changedBy }
	]}
	read={linkRead.frame('Loading the request link')}
/>

<style>
	@layer components {
		/* An address and a snippet are single unbreakable strings: let them
		   wrap inside the column, however narrow it is. */
		.address {
			overflow-wrap: anywhere;
		}
	}
</style>
