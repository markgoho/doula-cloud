<script lang="ts">
	/*
	 * Settings (#431, #2028): every setting a person may change, in four
	 * headed groups, each a row that is one link: its name and its current
	 * value. GOV.UK's Summary list is the shape a settings page takes, and
	 * the groups are Miller's Law: thirteen settings in one run had no group
	 * at all, and showed no value, so the timezone or the rates took a page
	 * each to read.
	 *
	 * A row is drawn only for someone who may change it (`MAY_CHANGE`,
	 * which names each write's role list). A Doula who is neither Owner
	 * nor Admin may change none (#2244), so hers is the empty state. The
	 * values come off the same loaders each setting's screen reads
	 * (`loadSettingsSummary`), side by side.
	 *
	 * Deletion is last and on its own, a quiet red link: it is the one
	 * act here that cannot be put back, and it must not read like "Rates".
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiBaseURL, apiFetchWithSession } from '#lib/api.js';
	import { hasSecondFactor as checkHasSecondFactor } from '#lib/roles.js';
	import { loadSettingsSummary, MAY_CHANGE, type SettingKey, type SettingsSummary } from '#lib/settingsSummary.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import LinkRows, { type LinkRow } from '#lib/components/molecules/LinkRows.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
		import OverviewHub from '#lib/components/templates/OverviewHub.svelte';
	import type { PracticeSession } from '../+layout.js';

	const practiceId = $derived(page.params.practiceId!);
	// The Membership comes off practices/[practiceId]/+layout.ts's
	// already-resolved read (#835), not a fetch of this page's own.
	const session = $derived((page.data as { session: PracticeSession }).session);
	// #1532: downloading the archive is one of the five acts the BFF
	// refuses without a second factor, so the row says what it needs in
	// place of a download link that would land her on the BFF's JSON.
	const hasSecondFactor = $derived(checkHasSecondFactor(session));

	let summary = $state<SettingsSummary | undefined>();

	onMount(async () => {
		summary = await loadSettingsSummary(apiFetchWithSession, practiceId, session);
	});

	interface SettingRow extends LinkRow {
		key: SettingKey;
	}

	interface SettingGroup {
		heading: string;
		/**
		The section's id, where a screen sends her back to the group
		rather than to the top of the hub.
		*/
		id?: string;
		rows: SettingRow[];
	}

	/*
	 * #2185: enrolling a second factor from the export's row sends her
	 * back to this group, where Download now is, not to the top of the
	 * hub with the export eleven rows below it.
	 */
	const securityGroupId = 'security-and-data';

	const groups: SettingGroup[] = $derived(
		(
		[
			{
				heading: 'Your Practice',
				rows: [
					{ key: 'name', label: 'Practice name', value: session.practiceName, href: resolve('/practices/[practiceId]/settings/name', { practiceId }) },
					{ key: 'website', label: 'Your website', value: '', href: resolve('/practices/[practiceId]/settings/website', { practiceId }) },
					{ key: 'requestLink', label: 'Request link', value: '', href: resolve('/practices/[practiceId]/settings/request-link', { practiceId }) },
					{ key: 'timezone', label: 'Timezone', value: '', href: resolve('/practices/[practiceId]/settings/timezone', { practiceId }) }
				]
			},
			{
				heading: 'Clients and care',
				rows: [
					{ key: 'clientFields', label: 'Client Fields', value: '', href: resolve('/practices/[practiceId]/settings/client-fields', { practiceId }) },
					{ key: 'planTemplates', label: 'Plan Templates', value: '', href: resolve('/practices/[practiceId]/settings/plan-templates', { practiceId }) },
					{ key: 'contractTemplate', label: 'Contract Template', value: '', href: resolve('/practices/[practiceId]/settings/contract-template', { practiceId }) },
					{ key: 'onCall', label: 'On-call rule', value: '', href: resolve('/practices/[practiceId]/settings/on-call', { practiceId }) }
				]
			},
			{
				heading: 'Money',
				rows: [
					// Getting paid, not Payments (#256): the route stays
					// `/settings/payments` (ADR-0032), but a Payment is money
					// received against an Invoice, which this screen holds none of.
					{ key: 'gettingPaid', label: 'Getting paid', value: '', href: resolve('/practices/[practiceId]/settings/payments', { practiceId }) },
					{ key: 'rates', label: 'Rates', value: '', href: resolve('/practices/[practiceId]/settings/rates', { practiceId }) },
					{ key: 'billingDetails', label: 'Billing details', value: '', href: resolve('/practices/[practiceId]/settings/billing-details', { practiceId }) },
					{ key: 'billingSetup', label: 'Billing setup', value: '', href: resolve('/practices/[practiceId]/settings/billing-setup', { practiceId }) },
					{ key: 'credits', label: 'Credits', value: '', href: resolve('/practices/[practiceId]/billing', { practiceId }) }
				]
			},
			{
				heading: 'Security and data',
				id: securityGroupId,
				rows: [
					{ key: 'mfa', label: 'Multi-factor authentication', value: '', href: resolve('/practices/[practiceId]/settings/mfa', { practiceId }) },
					{ key: 'blockedAddresses', label: 'Blocked email addresses', value: '', href: resolve('/practices/[practiceId]/settings/blocked-addresses', { practiceId }) },
					// #288: a download the browser fetches on its own, so the BFF's
					// own address rather than resolve(). Without a second factor
					// the row has no action: its value says what the act needs.
					{
						key: 'export',
						label: "Export this Practice's data",
						value: 'Download',
						href: `${apiBaseURL()}/api/practices/${practiceId}/export`
					}
				]
			}
		] satisfies SettingGroup[]
		)
			.map((group) => ({ ...group, rows: group.rows.filter((row) => MAY_CHANGE[row.key](session)) }))
			.filter((group) => group.rows.length > 0)
	);

	const isMayDelete = $derived(MAY_CHANGE.delete(session));
</script>

{#snippet value(row: SettingRow)}
	{@const read = summary?.[row.key]}
	{#if row.key === 'export' && !hasSecondFactor}
		<SecondFactorNeeded
			message="You need two-factor authentication before you can export this Practice's data."
			returnTo={`${page.url.pathname}#${securityGroupId}`}
		/>
	{:else if row.value !== ''}
		{row.value}
	{:else if read === undefined}
		<Skeleton variant="text" lines={1} label="Loading {row.label}" />
	{:else if read === 'unavailable'}
		Could not load this. Open it to see why.
	{:else}
		{read.text}
	{/if}
{/snippet}

{#snippet primary()}
	{#each groups as group (group.heading)}
		<section id={group.id}>
			<stack-l space="var(--space-related)">
				<Heading level={2} variant="section" text={group.heading} />
				<LinkRows
					rows={group.rows.map((row) => (!hasSecondFactor && row.key === 'export' ? { ...row, href: undefined } : row))}
					{value}
				/>
			</stack-l>
		</section>
	{/each}
	{#if isMayDelete}
		<div class="apart">
			<Link href={resolve('/practices/[practiceId]/settings/delete', { practiceId })} label="Delete this Practice" variant="error" />
		</div>
	{/if}
{/snippet}

{#snippet empty()}
	<!--
		#2244: a Doula who is neither Owner nor Admin may change no setting
		(the Plan Templates were her one, until their write was found to be
		OwnerOnly, #1407). She still reads both templates (ADR-0008), so her
		Settings says who changes these and where she reads them, rather
		than drawing a heading over nothing.
	-->
	<stack-l space="var(--space-related)">
		<Text text="Only a Practice Owner or Admin can change this Practice's settings." />
		<Link href={resolve('/practices/[practiceId]/settings/plan-templates', { practiceId })} label="Plan Templates" />
		<Link href={resolve('/practices/[practiceId]/settings/contract-template', { practiceId })} label="Contract Template" />
	</stack-l>
{/snippet}

<OverviewHub title="Settings" isEmpty={groups.length === 0 && !isMayDelete} {primary} {empty} />

<style>
	@layer components {
		section {
			max-inline-size: var(--form-max);
		}

		.apart {
			margin-block-start: var(--space-group);
		}
	}
</style>
