<script lang="ts">
	/*
	 * The first page of setting up a Practice (#2049): her name, and the
	 * email address and password she signs in with -- unless she is
	 * already signed in (#3377), when it is her name alone. Every "Set up a
	 * Practice" door opens here. See `signupJourney.svelte.ts` for the
	 * journey and where its draft lives.
	 *
	 * #1536 (decided on #1493): her name comes first, because an empty
	 * Practice name, two pages on, takes it.
	 */
	import { afterNavigate } from '$app/navigation';
	import { page } from '#lib/appState.svelte.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SignOutButton from '#lib/components/molecules/SignOutButton.svelte';
	import StaffNameFields from '#lib/components/molecules/StaffNameFields.svelte';
	import { takeOutcome } from '#lib/outcome.js';
	import { PASSWORD_HINT, PASSWORD_RULES, preloadCommonPasswords } from '#lib/passwordRule.js';
	import SignupQuestion from './SignupQuestion.svelte';
	import { FIELD_IDS, signOutFromSignup, signupDraft, youRefusals } from './signupJourney.svelte.js';

	// #1539: the list loads while she types, not when she continues.
	preloadCommonPasswords();

	signupDraft.takeSource(page.url.searchParams);

	// Not read at init alone: Sign out here navigates to this same page,
	// which stays mounted (#3758).
	let outcome = $state<string | undefined>();
	afterNavigate(() => {
		outcome = takeOutcome(page.url);
	});
</script>

<SignupQuestion
	stepId="you"
	{outcome}
	question={{ as: 'legend', text: 'About you' }}
	validate={() => youRefusals(signupDraft.answers, signupDraft.password, signupDraft.identity !== undefined)}
>
	{#snippet controls({ errorFor })}
		<!-- eslint-disable svelte/no-restricted-html-elements -- #1393, ADR-0016: hidden inputs, which no atom draws, carrying the address's UTM tags. -->
		<input type="hidden" name="utm_source" value={signupDraft.source.utmSource} />
		<input type="hidden" name="utm_medium" value={signupDraft.source.utmMedium} />
		<input type="hidden" name="utm_campaign" value={signupDraft.source.utmCampaign} />
		<input type="hidden" name="utm_content" value={signupDraft.source.utmContent} />
		<!-- eslint-enable svelte/no-restricted-html-elements -->
		<stack-l space="var(--space-5)">
			<StaffNameFields
				bind:firstName={
					() => signupDraft.answers.firstName, (value) => signupDraft.update({ firstName: value })
				}
				bind:lastName={
					() => signupDraft.answers.lastName, (value) => signupDraft.update({ lastName: value })
				}
				firstId={FIELD_IDS.firstName}
				lastId={FIELD_IDS.lastName}
				firstError={errorFor(FIELD_IDS.firstName)}
				lastError={errorFor(FIELD_IDS.lastName)}
			/>
			{#if signupDraft.identity}
				<!-- #3377: sent here by /no-practice, so she is signed in. The
				     address is the account's and there is no password to ask. -->
				<stack-l space="var(--space-related)">
					<p>You are signed in as <strong>{signupDraft.identity.email}</strong>.</p>
					<SignOutButton signOut={signOutFromSignup} />
				</stack-l>
			{:else}
				<LabeledField id={FIELD_IDS.email} label="Email address" error={errorFor(FIELD_IDS.email)}>
					{#snippet children({ id, describedBy, invalid })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							type="email"
							value={signupDraft.answers.email}
							onInput={(value) => signupDraft.update({ email: value })}
							required
							autocomplete="email"
						/>
					{/snippet}
				</LabeledField>
				<!-- ADR-0026's 15-character rule, stated before she types (#1538),
				     and told to a password manager so a generated one passes it
				     (#1813). -->
				<LabeledField
					id={FIELD_IDS.password}
					label="Password"
					hint={PASSWORD_HINT}
					error={errorFor(FIELD_IDS.password)}
				>
					{#snippet children({ id, describedBy, invalid })}
						<TextInput
							{id}
							{describedBy}
							{invalid}
							type="password"
							value={signupDraft.password}
							onInput={(value) => (signupDraft.password = value)}
							required
							minlength={6}
							autocomplete="new-password"
							passwordrules={PASSWORD_RULES}
						/>
					{/snippet}
				</LabeledField>
			{/if}
		</stack-l>
	{/snippet}
</SignupQuestion>
