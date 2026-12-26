<script lang="ts">
	/*
	 * What a pending invitation offers, its roles and employment type
	 * (#3762). Change on the invitation's card opens it. Both halves are on
	 * one page, as the invite form asks them. An Owner's or an Admin's, as
	 * the endpoint is; an Admin is told who can where it invites an Owner.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadInvitation, updateInvitation, type InvitationSummary } from '#lib/staff.js';
	import { canActOnRoster, isOwnerOrAdmin, membershipSummary, rolesToGive, rosterRefusal, type EmploymentType } from '#lib/roles.js';
	import { orOpenOffers } from '#lib/openOffers.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import MembershipFields from '#lib/components/molecules/MembershipFields.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import { rosterHref } from '../../[staffId]/member.js';

	const rolesName = 'invitation-roles';

	const practiceId = $derived(page.params.practiceId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const roleChoices = $derived(rolesToGive(session));
	const rolesFieldId = $derived(checkboxFieldId(rolesName, roleChoices[0]!.value));
	const fieldIds = $derived({ roles: rolesFieldId });
	const backHref = $derived(rosterHref(practiceId));

	const invitationRead = new PageRead<InvitationSummary>();
	const invitation = $derived(invitationRead.value);
	const isRefused = $derived(!isOwnerOrAdmin(session) || (invitation !== undefined && !canActOnRoster(session, invitation.roles)));
	const submission = new FormSubmission();

	let roles = $state<string[]>([]);
	let employmentType = $state<EmploymentType>('employee');

	onMount(async () => {
		if (isRefused) return;
		await invitationRead.load(async () => {
			const loaded = await loadInvitation(apiFetchWithSession, practiceId, page.params.invitationId!);
			if (loaded.expired) throw new Error("This invitation has expired, so you can't change it.");
			roles = [...loaded.roles];
			employmentType = loaded.employmentType;
			return loaded;
		}, "We couldn't load this invitation.");
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (roles.length === 0) return [{ message: 'Select at least one role', targetId: rolesFieldId }];
			const { invitationId, address } = invitation!;
			await updateInvitation(apiFetchWithSession, practiceId, invitationId, roles, employmentType);
			await gotoWithOutcome(backHref, `The invitation to ${address} is now ${membershipSummary(roles, employmentType)}.`);
		}, orOpenOffers(practiceId, fieldIds, orThrownErrors(fieldIds)));
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet refusal()}
	<Notice variant="info" message={rosterRefusal(session, 'change an invitation', "change an owner's invitation")} />
{/snippet}

{#snippet who()}
	{#if invitation}
		<div class="address"><Text text={invitation.address} /></div>
	{/if}
{/snippet}

{#snippet membership()}
	<MembershipFields
		{roles}
		{roleChoices}
		{employmentType}
		{rolesName}
		employmentTypeName="invitation-employment-type"
		rolesError={submission.errorFor(rolesFieldId)}
		rolesErrorLinks={submission.linksFor(rolesFieldId)}
		onRolesChange={(next) => (roles = next)}
		onEmploymentTypeChange={(next) => (employmentType = next)}
	/>
{/snippet}

{#snippet actions()}
	<Button type="submit" label="Save" loading={submission.isSubmitting} />
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks its own regions, so the `<form>` here owns the submit and arranges nothing. -->
<form onsubmit={handleSubmit} novalidate {@attach keepsTyped(() => `invitation:${page.params.invitationId}`)}>
	<FormPage
		title="Change invitation"
		backHref={isRefused ? backHref : undefined}
		cancelHref={isRefused ? undefined : backHref}
		intro={who}
		fieldsets={[{ content: isRefused ? refusal : membership }]}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		actions={isRefused ? undefined : actions}
		read={isRefused ? LOADED_PAGE : invitationRead.frame('Loading this invitation')}
	/>
</form>

<style>
	@layer components {
		.address {
			overflow-wrap: anywhere;
		}
	}
</style>
