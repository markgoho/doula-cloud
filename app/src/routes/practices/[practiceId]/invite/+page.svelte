<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
import { routeRequest } from '#lib/bffRoute.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import MembershipFields from '#lib/components/molecules/MembershipFields.svelte';
	import { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.svelte';
	import { isOwnerOrAdmin, rolesToGive, rosterRefusal, type EmploymentType } from '#lib/roles.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { refusalErrors } from '#lib/formErrors.js';
	import { OpenOffersRefusal, orOpenOffers, membershipRefusal } from '#lib/openOffers.js';
	import { FormSubmission, orServiceProblem, type FormError } from '#lib/formSubmission.svelte.js';
	import type { PracticeSession } from '../+layout.js';
	import { rosterHref } from '../staff/[staffId]/member.js';

	const INVITE = 'POST /api/practices/{practiceId}/staff/invitations';
	const title = 'Invite a Staff member';
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canInvite = $derived(isOwnerOrAdmin(session));
	const roleChoices = $derived(rolesToGive(session));

	const emailId = 'invite-email';
	// The role checkboxes share one name, and CheckboxGroup builds each
	// box's id from it, so the summary entry points at the first one.
	const rolesName = 'invite-roles';
	const rolesFieldId = $derived(checkboxFieldId(rolesName, roleChoices[0]!.value));
	// docs/api-design.md section 7's Details is keyed by the DTO's own
	// JSON field name -- the POST body a few lines below.
	// The employment-type radios share one name, and RadioGroup builds
	// each option's id from it, so the summary entry points at the first
	// one -- GOV.UK's rule for a group, the same shape rolesFieldId takes.
	const employmentTypeName = 'invite-employment-type';
	const employmentTypeFieldId = radioFieldId(employmentTypeName, 'employee');
	// Keyed by the BFF's own json tags (staffauth.InviteRequest), so a
	// refusal it names lands on the control it is about (#488).
	const inviteFieldIds = $derived({
		email: emailId,
		roles: rolesFieldId,
		employmentType: employmentTypeFieldId
	});

	let email = $state('');
	/*
	 * Both open with nothing chosen (#1912, ADR-0055): the roles and the
	 * employment type are facts about the person being invited, and an
	 * answer chosen in advance could go through unread. Employment
	 * type decides which work is hers (ADR-0008).
	 */
	let roles = $state<string[]>([]);
	let employmentType = $state<EmploymentType | undefined>();
	const submission = new FormSubmission();
	let invitedAddress = $state('');

	/*
	 * "Select", not "Choose", for a checkbox group -- GOV.UK's own verb for
	 * picking from options on screen, where "Enter" is for typing. The old
	 * wording was "Choose at least one role." with a full stop; an error
	 * message is not a sentence in prose, so it takes neither.
	 */
	function findRefusals(): FormError[] {
		const found: FormError[] = [];
		if (email.trim() === '')
			found.push({ message: "Enter the Staff member's email address", targetId: emailId });
		if (roles.length === 0)
			found.push({ message: 'Select at least one role', targetId: rolesFieldId });
		// The same words as the BFF's staffauth.MsgEmploymentTypeNeeded.
		if (employmentType === undefined)
			found.push({ message: 'Select an employment type', targetId: employmentTypeFieldId });
		return found;
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		invitedAddress = '';

		await submission.run(async () => {
			const refusals = findRefusals();
			if (refusals.length > 0) {
				return refusals;
			}

			const response = await apiFetchWithSession(
				...routeRequest(
					INVITE,
					{ practiceId: page.params.practiceId! },
					{
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ email, roles, employmentType })
					}
				)
			);
			if (!response.ok) {
				const refusal = await membershipRefusal(INVITE, response.clone());
				if (refusal instanceof OpenOffersRefusal) return refusal;
				return await refusalErrors(response, inviteFieldIds);
			}

			invitedAddress = email;
			email = '';
			roles = [];
			employmentType = undefined;
		}, orOpenOffers(page.params.practiceId!, inviteFieldIds, orServiceProblem));
	}
</script>

<!-- No name field: the Invitation carries an address and a Membership,
     and the person names herself when she accepts. -->
{#snippet who()}
	<LabeledField id={emailId} label="Email address" error={submission.errorFor(emailId)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				type="email"
				value={email}
				onInput={(value) => (email = value)}
				required
			/>
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet membership()}
	<MembershipFields
		{roles}
		{roleChoices}
		{employmentType}
		{rolesName}
		{employmentTypeName}
		rolesError={submission.errorFor(rolesFieldId)}
		rolesErrorLinks={submission.linksFor(rolesFieldId)}
		employmentTypeError={submission.errorFor(employmentTypeFieldId)}
		onRolesChange={(next) => (roles = next)}
		onEmploymentTypeChange={(next) => (employmentType = next)}
	/>
{/snippet}

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet actions()}
	<Button type="submit" label="Send invite" loading={submission.isSubmitting} />
	<!-- The accept link is not shown here and never reaches this response:
	     it goes to the invited address only, so accepting is proof she
	     controls that mailbox.

	     The confirmation sits beside the button she just pressed rather
	     than in a banner at the top, the same call `account` made; unlike
	     `account` it stays inside the Template, which owns the page
	     measure and gutters. -->
	{#if invitedAddress}
		<Notice
			variant="status"
			message="Invited. An email with a link to join is on its way to {invitedAddress}."
		/>
	{/if}
{/snippet}

{#snippet refusal()}
	<Notice variant="info" message={rosterRefusal(session, 'invite a Staff member', 'invite an owner')} />
{/snippet}

<!--
	Two groups, neither named. GOV.UK's grouping test is whether the fields
	answer one question: "who are you inviting" is the address, and "what
	will she be here" is the Membership. Naming them would print two
	legends nobody needs -- the h1 already says what the page
	is -- so they are unnamed groups, which is the case #425 asked this
	Template to handle. Two groups rather than one because the brief puts
	28px between labeled field groups and 20px between consecutive
	fields, and `FormPage`'s outer stack is the 28px one.
-->
<!-- `novalidate`: the page refuses the submit and lists every reason at
     once, rather than the browser stopping at the first empty field (#467). -->
{#if canInvite}
	<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing; a `StackedForm` would put a second, empty stack around one child. -->
	<form onsubmit={handleSubmit} novalidate {@attach keepsTyped(() => 'invite')}>
		<FormPage
			{title}
			fieldsets={[{ content: who }, { content: membership }]}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			{actions}
		/>
	</form>
{:else}
	<FormPage {title} backHref={rosterHref(page.params.practiceId!)} fieldsets={[{ content: refusal }]} />
{/if}
