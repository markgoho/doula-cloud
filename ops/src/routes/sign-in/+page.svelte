<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import {
		getMultiFactorResolver,
		signInWithEmailAndPassword,
		signOut,
		TotpMultiFactorGenerator,
		type MultiFactorError,
		type MultiFactorResolver,
		type UserCredential
	} from 'firebase/auth';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { emulatorAssertion, getOperatorAuth, sendEmulatorCode } from '#lib/firebase.js';
	import { codeListURL, isPhoneHint } from '#lib/phoneFactor.js';
	import { exchangeToken } from '#lib/session.js';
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
	let step = $state<'credentials' | 'challenge' | 'emulator'>('credentials');
	let errors = $state<FormError[]>([]);
	let isSubmitting = $state(false);
	let resolver: MultiFactorResolver | undefined;
	let verificationId = '';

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
				resolver = getMultiFactorResolver(getOperatorAuth(), error as MultiFactorError);
				if (emulatorCodes && resolver.hints.slice(0, 1).some((hint) => isPhoneHint(hint))) {
					verificationId = await sendEmulatorCode(resolver);
					step = 'emulator';
					return [];
				}
				step = 'challenge';
				return [];
			}
		});
	}

	function answerChallenge(event: SubmitEvent) {
		event.preventDefault();
		void submit(async () => {
			const empty = codeFieldError(code, codeId);
			if (empty) return [empty];
			try {
				const digits = code.replaceAll(/\s/g, '');
				const assertion =
					step === 'emulator'
						? emulatorAssertion(verificationId, digits)
						: TotpMultiFactorGenerator.assertionForSignIn(resolver!.hints[0]!.uid, digits); // #3797: the challenge step is reached only after a hint was listed
				return await finish(await resolver!.resolveSignIn(assertion));
			} catch (error) {
				return [codeRefusal(error, codeId)];
			}
		});
	}
</script>

<svelte:head><title>Sign in – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if step === 'credentials'}
	<Heading level={1} text="Sign in" />
	<p class="sub">For DoulaCloud's own operator logins.</p>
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
			<Button label="Sign in" type="submit" loading={isSubmitting} />
		</stack-l>
	</form>
{:else if step === 'emulator'}
	<Heading level={1} text="Enter the code from the Auth emulator" />
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve, svelte/no-restricted-html-elements -- the Auth emulator's list, outside ops; Link would open a new tab and add words to the link -->
	<p>The emulator texts nothing. <a href={emulatorCodes}>Open its list of codes</a> and use the newest.</p>
	<form novalidate onsubmit={answerChallenge}>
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
	<Heading level={1} text="Enter the code from your authenticator app" />
	<form novalidate onsubmit={answerChallenge}>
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
