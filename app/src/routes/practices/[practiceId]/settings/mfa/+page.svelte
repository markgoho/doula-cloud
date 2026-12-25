<script lang="ts">
	/*
	 * Where an Owner raises MFA from "optional for every Staff member" to
	 * "mandatory for every Staff member" (#606). Until #1531 an Owner was
	 * always held to it; since then she is held to it only by this switch
	 * and by the five acts that need it (#1532).
	 *
	 * The PUT below refuses without an X-Confirmed header (400) on the
	 * theory that the client has already shown what it is about to do --
	 * so turning the switch on follows GOV.UK's confirmation-page pattern
	 * (docs/design/govuk-alignment.md, ADR-0021) and names how many Staff
	 * have no two-factor authentication yet, because those are the accounts that stop
	 * being able to sign in the moment this saves. Turning it off bars
	 * nobody, so it saves straight away -- the same shape payments'
	 * "Connect Stripe" button already uses for a consequential action with
	 * nothing to confirm.
	 *
	 * The GET this reads is Owner-only server-side, one notch narrower
	 * than payments' status endpoint (Owner or Admin, #267) and narrower
	 * still than website's, which any Staff member may read. So a
	 * non-Owner is never asked for it: she sees a notice and nothing about
	 * the setting itself, rather than a status everyone else's settings
	 * screens show with only the button removed.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { hasSecondFactor as checkHasSecondFactor, isOwner as checkIsOwner } from '#lib/roles.js';
	import {
		loadMfaRequirementImpact,
		setMfaRequired,
		type MfaRequirementImpact
	} from '#lib/mfaRequirement.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import type { PracticeSession } from '../../+layout.js';

	// The Membership comes off practices/[practiceId]/+layout.ts's
	// already-resolved read (#835), not a fetch of this page's own.
	const session = $derived((page.data as { session: PracticeSession }).session);
	let isOwner = $derived(checkIsOwner(session));
	// #1532: turning the switch on is one of the five acts the BFF refuses
	// without a second factor of her own. `hasSecondFactor` (#lib/roles.ts)
	// holds the rule for a session that says nothing.
	const hasSecondFactor = $derived(checkHasSecondFactor(session));

	const impactRead = new PageRead<MfaRequirementImpact>();
	const impact = $derived(impactRead.value);
	const LOAD_FAILURE = "We couldn't load this setting.";
	let toggleError = $state('');
	let successNotice = $state('');
	let isConfirmOpen = $state(false);
	let isSubmitting = $state(false);

	onMount(async () => {
		// The impact endpoint is Owner-only server-side (narrower than
		// payments' Owner-or-Admin status read, and than website's); asking
		// a non-Owner for it would only earn a 403 she has no use for, so
		// this never asks.
		if (isOwner) {
			await impactRead.load(readImpact, LOAD_FAILURE);
		}
	});

	function readImpact(): Promise<MfaRequirementImpact> {
		return loadMfaRequirementImpact(apiFetchWithSession, page.params.practiceId!);
	}

	// Common to both directions: the confirmation step before this runs is
	// the only thing that differs between them (#606).
	async function save(isRequired: boolean, confirmedMessage: string) {
		toggleError = '';
		successNotice = '';
		isSubmitting = true;
		try {
			await setMfaRequired(apiFetchWithSession, page.params.practiceId!, isRequired);
			successNotice = confirmedMessage;
			// A re-read in place: if it fails, the save still happened, so
			// the page and its success notice stay, and the failure is said
			// beside them rather than in place of them.
			await impactRead.refresh(readImpact, LOAD_FAILURE);
		} catch (error_) {
			toggleError = error_ instanceof Error ? error_.message : "We couldn't save this setting. Try again.";
			throw error_;
		} finally {
			isSubmitting = false;
		}
	}

	function handleRequireAll() {
		isConfirmOpen = true;
	}

	// Rethrown by save() so ConfirmDialog stays open and renders toggleError
	// inside itself (#804).
	async function handleConfirmRequireAll() {
		await save(true, 'Every Staff member must now sign in with two-factor authentication.');
	}

	async function handleStopRequiring() {
		try {
			await save(false, 'Staff without two-factor authentication can sign in without it again.');
		} catch {
			// No ConfirmDialog gates this direction (#606) -- toggleError set
			// by save() above already renders on the page, so there is
			// nothing here that needs the rejection.
		}
	}

	// Singular/plural verbs, not just nouns ("has" vs "have"), spelled out
	// per branch rather than built from one suffix. Plain if/else, not a
	// nested ternary (unicorn/no-nested-ternary).
	function requireConsequence(count: number): string {
		if (count === 0) {
			return 'Every Staff member already has two-factor authentication set up, so nobody will be signed out.';
		}
		if (count === 1) {
			return "1 Staff member has no two-factor authentication yet, and won't be able to sign in to this Practice without one.";
		}
		return `${count} Staff members have no two-factor authentication yet, and won't be able to sign in to this Practice without one.`;
	}

	let confirmConsequence = $derived(
		impact === undefined ? '' : requireConsequence(impact.withoutSecondFactor)
	);

	// A non-Owner's roles are already known from page.data.session, so
	// there is nothing further to load for her: her page is loaded as it is.
	const read = $derived(isOwner ? impactRead.frame('Loading this setting') : LOADED_PAGE);
</script>

{#snippet intro()}
	<Text
		text="Every Staff member will need two-factor authentication to sign in, Owners too."
	/>
{/snippet}

{#snippet body()}
	{#if !isOwner}
		<Notice variant="info" message="Only a Practice Owner can view or change this setting." />
	{:else}
		<!--
			A non-null assertion, not another `{#if impact}`: `body` only
			renders once `read` is loaded, which for an Owner is once
			`impact` is -- so `impact` is always defined by the time this
			runs, the same reasoning payments/+page.svelte's own `status!`
			uses.
		-->
		<!--
			A status is a row (#2046): the key and its badge on one line of a
			summary list, and the count a row of its own, where a label
			sentence with a colon and a pill beside it dropped the pill
			under its label at 320px.
		-->
		<SummaryList
			rows={[
				{ label: 'Status', value: impact!.required ? 'On for every Staff member' : 'Off' },
				...(impact!.billing
					? [
							{
								label: 'Set automatically',
								value: 'This Practice has sent an eligibility check or claim'
							}
						]
					: []),
				{ label: 'Staff without two-factor authentication', value: String(impact!.withoutSecondFactor) }
			]}
		>
			{#snippet value(row, index)}
				{#if index === 0}
					<Badge label={row.value} variant={impact!.required ? 'success' : 'neutral'} />
				{:else}
					{row.value}
				{/if}
			{/snippet}
		</SummaryList>
		{#if !hasSecondFactor && !impact!.required}
			<SecondFactorNeeded
				message="You need two-factor authentication yourself before you can require it for every Staff member."
				returnTo={page.url.pathname}
			/>
		{/if}
		{#if successNotice}
			<Notice variant="status" message={successNotice} />
		{/if}
		{#if impactRead.refreshError}
			<Notice variant="error" message={impactRead.refreshError} />
		{/if}
		{#if toggleError && !isConfirmOpen}
			<!-- Require-all's own failure renders inside ConfirmDialog while
			     it is open (#804); this is Stop-requiring's, which has no
			     dialog to gate it. -->
			<Notice variant="error" message={toggleError} />
		{/if}
	{/if}
{/snippet}

{#snippet actions()}
	{#if isOwner && !impact!.billing}
		{#if impact!.required}
			<Button
				label="Stop requiring it"
				variant="secondary"
				loading={isSubmitting}
				onClick={handleStopRequiring}
			/>
		{:else if hasSecondFactor}
			<Button label="Require it for all Staff" loading={isSubmitting} onClick={handleRequireAll} />
		{/if}
	{/if}
{/snippet}

{#snippet help()}
	{#if isOwner}
		<SettingHelp
			href={settingHelpHref('mfa', session)}
			name="two-factor authentication"
			text="Two-factor authentication means a password isn't enough to sign in: a code from a phone app is needed too. It protects your Clients' records if a password is stolen."
		/>
	{/if}
{/snippet}

<FormPage {help} isWide title="Two-factor authentication for all Staff" {intro} fieldsets={[{ content: body }]} {actions} {read} />

<ConfirmDialog
	bind:open={isConfirmOpen}
	title="Require two-factor authentication for every Staff member"
	consequence={confirmConsequence}
	confirmLabel="Require it for all Staff"
	error={toggleError}
	onConfirm={handleConfirmRequireAll}
/>
