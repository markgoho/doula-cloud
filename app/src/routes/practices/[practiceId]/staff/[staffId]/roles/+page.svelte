<script lang="ts">
	/*
	 * A Staff member's roles, as one question (#2041). The Change on the
	 * Roles row of the Staff member's page opens it.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import CheckboxGroup, { checkboxFieldId } from '#lib/components/molecules/CheckboxGroup.svelte';
	import { ROLE_DESCRIPTIONS, rolesInWords, rolesToGive } from '#lib/roles.js';
	import { updateMembership } from '#lib/staff.js';
	import type { FormError } from '#lib/formSubmission.svelte.js';
	import MembershipQuestion from '../MembershipQuestion.svelte';
	import { staffRoute } from '../staffRoute.svelte.js';

	const route = staffRoute();
	const options = $derived(rolesToGive(route.session).map((option) => ({ ...option, description: ROLE_DESCRIPTIONS[option.value] })));

	const rolesName = 'membership-roles';
	// GOV.UK sends a group's error to its first box: a <fieldset> takes no
	// focus.
	const rolesFieldId = $derived(checkboxFieldId(rolesName, options[0]!.value));

	let roles = $state<string[]>([]);

	// A Membership always holds at least one role (membership.go refuses
	// an empty set), so the page says so before it asks the server.
	function validate(): FormError[] {
		return roles.length === 0 ? [{ message: 'Select at least one role', targetId: rolesFieldId }] : [];
	}
</script>

<MembershipQuestion
	subject="roles"
	question={(name) => `Which roles does ${name} have?`}
	start={(member) => (roles = [...member.roles])}
	{validate}
	fieldIds={{ roles: rolesFieldId }}
	save={async (member, practiceId) => {
		await updateMembership(apiFetchWithSession, practiceId, member.staffId, roles, member.employmentType);
		return `${member.name}'s roles are now ${rolesInWords(roles)}.`;
	}}
>
	{#snippet controls(submission)}
		<CheckboxGroup
			name={rolesName}
			{options}
			value={roles}
			onChange={(chosen) => (roles = chosen)}
			error={submission.errorFor(rolesFieldId)}
			errorLinks={submission.linksFor(rolesFieldId)}
		/>
	{/snippet}
</MembershipQuestion>
