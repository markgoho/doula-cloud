<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import {
		getMultiFactorResolver,
		signInWithEmailAndPassword,
		signOut,
		type MultiFactorError,
		type UserCredential
	} from 'firebase/auth';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { emulatorAssertion, getOperatorAuth, sendEmulatorCode } from '#lib/firebase.js';
	import { codeListURL, isPhoneHint } from '#lib/phoneFactor.js';
	import { answerChallenge as answerWithTotp, challengeOf, type MfaChallenge } from '#lib/mfaChallenge.js';
	import { arePasskeysSupported, signInWithPasskey } from '#lib/passkeys.js';
	import { exchangeToken, SERVICE_PROBLEM } from '#lib/session.js';
	import {
		codeFieldError,
		codeRefusal,
		credentialRefusal,
		isSecondFactorRequired,
		type FormError
	} from '#lib/authRefusal.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const emailId = 'email';
	const passwordId = 'password';
	const codeId = 'code';
	const emulatorCodes = codeListURL(
		import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST as string | undefined,
		import.meta.env.VITE_OPS_TENANT_ID as string
	);

	let email = $state('');
	let password = $state('');
	let code = $state('');
	let flow = $state.raw<{ step: 'credentials' } | { step: 'challenge'; challenge: MfaChallenge } | { step: 'emulator'; challenge: MfaChallenge; verificationId: string }>({ step: 'credentials' });
	let errors = $state<FormError[]>([]);
	let isSubmitting = $state(false);

	const errorFor = (field: string) => errors.find((error) => error.targetId === field)?.message;

	async function submit(work: () => Promise<FormError[]>) {
		isSubmitting = true;
		try {
			errors = await work();
		} finally {
			isSubmitting = false;
		}
	}

	async function finish(credential: UserCredential): Promise<FormError[]> {
		const result = await exchangeToken(await credential.user.getIdToken());
		if (result.kind === 'enroll') {
			await goto(resolve('/enroll'));
			return [];
		}
		await signOut(getOperatorAuth());
		if (result.kind === 'refused') return [{ message: result.message }];
		await goto(resolve('/'));
		return [];
	}

	function usePasskey() {
		void submit(async () => {
			try {
				const refused = await signInWithPasskey();
				if (refused.length === 0) await goto(resolve('/'));
				return refused;
			} catch {
				return [{ message: SERVICE_PROBLEM }];
			}
		});
	}

	function signIn(event: SubmitEvent) {
		event.preventDefault();
		void submit(async () => {
			const empty: FormError[] = [];
			if (email.trim() === '') empty.push({ message: 'Enter your email address', targetId: emailId });
			if (password === '') empty.push({ message: 'Enter your password', targetId: passwordId });
			if (empty.length > 0) return empty;
			try {
				return await finish(await signInWithEmailAndPassword(getOperatorAuth(), email.trim(), password));
			} catch (error) {
				if (!isSecondFactorRequired(error)) return [credentialRefusal(error, passwordId)];
				const challenge = challengeOf(getMultiFactorResolver(getOperatorAuth(), error as MultiFactorError));
				if (emulatorCodes && isPhoneHint(challenge.hint)) {
					flow = { step: 'emulator', challenge, verificationId: await sendEmulatorCode(challenge.resolver) };
					return [];
				}
				flow = { step: 'challenge', challenge };
				return [];
			}
		});
	}

	function answer(event: SubmitEvent, resolveWith: (digits: string) => Promise<UserCredential>) {
		event.preventDefault();
		void submit(async () => {
			const empty = codeFieldError(code, codeId);
			if (empty) return [empty];
			try {
				return await finish(await resolveWith(code.replaceAll(/\s/g, '')));
			} catch (error) {
				return [codeRefusal(error, codeId)];
			}
		});
	}
</script>

<svelte:head><title>Sign in – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if flow.step === 'credentials'}
	<Heading level={1} text="Sign in" />
	<p class="sub">For DoulaCloud's own operator accounts.</p>
	{#if arePasskeysSupported()}
		<div><Button label="Sign in with a passkey" loading={isSubmitting} onClick={usePasskey} /></div>
		<Heading level={2} text="Or use your password" />
	{/if}
	<form novalidate onsubmit={signIn}>
		<stack-l>
			<LabeledField id={emailId} label="Email address" error={errorFor(emailId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="email"
						autocomplete="username"
						value={email}
						onInput={(next) => (email = next)}
					/>
				{/snippet}
			</LabeledField>
			<LabeledField id={passwordId} label="Password" error={errorFor(passwordId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="password"
						autocomplete="current-password"
						value={password}
						onInput={(next) => (password = next)}
					/>
				{/snippet}
			</LabeledField>
			<Button label="Sign in" type="submit" variant={arePasskeysSupported() ? 'secondary' : 'primary'} loading={isSubmitting} />
		</stack-l>
	</form>
{:else if flow.step === 'emulator'}
	{@const emulator = flow}
	<Heading level={1} text="Enter the code from the Auth emulator" />
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve, svelte/no-restricted-html-elements -- the Auth emulator's list, outside ops; Link would open a new tab and add words to the link -->
	<p>The emulator texts nothing. <a href={emulatorCodes}>Open its list of codes</a> and use the newest.</p>
	<form novalidate onsubmit={(event) => answer(event, (digits) => emulator.challenge.resolver.resolveSignIn(emulatorAssertion(emulator.verificationId, digits)))}>
		<stack-l>
			<LabeledField id={codeId} label="Emulator code" error={errorFor(codeId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						inputmode="numeric"
						autocomplete="one-time-code"
						value={code}
						onInput={(next) => (code = next)}
					/>
				{/snippet}
			</LabeledField>
			<Button label="Continue" type="submit" loading={isSubmitting} />
		</stack-l>
	</form>
{:else}
	{@const challenge = flow.challenge}
	<Heading level={1} text="Enter the code from your authenticator app" />
	<form novalidate onsubmit={(event) => answer(event, (digits) => answerWithTotp(challenge, digits))}>
		<stack-l>
			<LabeledField id={codeId} label="Authenticator app code" hint="The 6-digit code your app shows for DoulaCloud operations." error={errorFor(codeId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						inputmode="numeric"
						autocomplete="one-time-code"
						value={code}
						onInput={(next) => (code = next)}
					/>
				{/snippet}
			</LabeledField>
			<Button label="Continue" type="submit" loading={isSubmitting} />
		</stack-l>
	</form>
{/if}
