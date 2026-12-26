<script lang="ts">
	/*
	 * Setting up two-factor authentication (#606), step by step: the password,
	 * then a QR code and a key for the authenticator app, then the code the
	 * app shows. The page at `/mfa/enroll` and the drawer on Your account draw
	 * the same steps.
	 *
	 * The password is always asked for again. The BFF session cookie is a
	 * different thing from the JS SDK's own signed-in user, which every
	 * session exchange in this app signs out (#149), so there is no branch on
	 * `getFirebaseAuth().currentUser` to skip it.
	 */
	import { onMount } from 'svelte';
	import {
		multiFactor,
		signInWithEmailAndPassword,
		signOut,
		TotpMultiFactorGenerator,
		type User
	} from 'firebase/auth';
	import QRCode from 'qrcode';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { getFirebaseAuth } from '#lib/firebase.js';
	import { apiBaseURL, apiFetchWithSession } from '#lib/api.js';
	import { tellOtherTabs } from '#lib/sessionChannel.js';
	import { routeRequest } from '#lib/bffRoute.js';
	import {
		isUnverifiedEmail,
		passwordReauthRefusal,
		refusalMessage,
		refusalOrConfirmable,
		totpCodeRefusal,
		UNVERIFIED_EMAIL
	} from '#lib/formErrors.js';
	import { orServiceProblem, type FormSubmission } from '#lib/formSubmission.svelte.js';
	import type { SessionInfo } from '#lib/landing.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ContinueWithWarning from '#lib/components/molecules/ContinueWithWarning.svelte';
	import PasswordField from '#lib/components/molecules/PasswordField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import TotpCodeField from '#lib/components/molecules/TotpCodeField.svelte';

	interface Properties {
		/**
		Who is signed in, once that is known; nothing where they are on their way to sign in.
		*/
		readSession: () => Promise<SessionInfo | undefined>;
		/**
		The caller's own, since the caller draws what it is refused for.
		*/
		submission: FormSubmission;
		step?: 'password' | 'verify-email' | 'setup' | 'confirm-sign-out';
		/**
		The level of its headings, one under the caller's own.
		*/
		headingLevel?: 2 | 3;
		/**
		Where Cancel goes on a page. A drawer gives `onCancel` instead.
		*/
		cancelHref?: string;
		onCancel?: () => void;
		/**
		It is on, and this browser's session shows it.
		*/
		onEnrolled: () => Promise<void> | void;
	}

	let {
		readSession,
		submission,
		step = $bindable('password'),
		headingLevel = 2,
		cancelHref,
		onCancel,
		onEnrolled
	}: Properties = $props();

	const passwordId = 'mfa-enroll-password';
	const codeId = 'mfa-enroll-code';

	let session = $state<SessionInfo | undefined>();
	const email = $derived(session?.email ?? '');
	const isOwner = $derived(session?.memberships.some(({ roles }) => roles.includes('owner')) ?? false);
	let password = $state('');
	let code = $state('');
	let qrCodeDataUrl = $state('');
	let secretKey = $state('');
	let setupHref = $state('');
	let copyOutcome = $state('');
	let signOutWarning = $state<string | undefined>();

	/*
	 * Held across the two steps without being `$state`: neither is ever
	 * read by the markup, only by the handler that runs after the one that
	 * set it -- the same reason `accept-invite` keeps its own step-one
	 * `credential` as a plain variable.
	 */
	let enrollingUser: User | undefined;
	let totpSecret: Awaited<ReturnType<typeof TotpMultiFactorGenerator.generateSecret>> | undefined;
	// The freshly-minted, second-factor-showing ID token #816's confirmed
	// retry re-sends -- computed once in handleCodeSubmit rather than
	// re-derived, since a second `getIdToken(true)` call is a second
	// network round trip for no reason the retry needs.
	let pendingIdToken = '';

	let sessionProbe: Promise<SessionInfo | undefined> | undefined;

	onMount(async () => {
		sessionProbe = readSession();
		session = await sessionProbe;
	});

	function signOutOfFirebaseSDK() {
		void signOut(getFirebaseAuth());
	}

	// #167's shared-device concern: a live client-side Identity Platform
	// sign-in must not survive her navigating away mid-flow, success or
	// abandonment alike. Every exit this component has -- both handlers'
	// own `signOut` calls included -- is a no-op by the time this runs, so
	// there is nothing to guard; the guard is here for the exits that skip
	// them, chiefly leaving the page.
	onMount(() => signOutOfFirebaseSDK);

	async function handlePasswordSubmit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submission.run(async () => {
			if (password === '') {
				return [{ message: 'Enter your password', targetId: passwordId }];
			}

			const probed = await sessionProbe;
			if (!probed) return;

			const credential = await signInWithEmailAndPassword(getFirebaseAuth(), probed.email, password);
			enrollingUser = credential.user;

			await openEnrollmentSession(enrollingUser);
		}, (refusal) => (Array.isArray(refusal) ? refusal : [passwordReauthRefusal(refusal, passwordId)]));
	}

	/*
	 * Identity Platform refuses a second factor for an address no one has
	 * proven (#1504), and a new Owner arrives here before the message
	 * signup sent has reached her. So verification comes first: the
	 * sign-in just made reports whether the address is verified, and the
	 * platform's own refusal is caught too, for the race where she
	 * verified or changed it between the two. Either way she is told what
	 * to do, never shown a QR code step that cannot succeed.
	 */
	async function openEnrollmentSession(user: User): Promise<void> {
		if (!user.emailVerified) {
			step = 'verify-email';
			return;
		}
		try {
			const enrollment = await multiFactor(user).getSession();
			totpSecret = await TotpMultiFactorGenerator.generateSecret(enrollment);
		} catch (error) {
			if (!isUnverifiedEmail(error)) throw error;
			step = 'verify-email';
			return;
		}
		setupHref = totpSecret.generateQrCodeUrl(email, 'DoulaCloud');
		qrCodeDataUrl = await QRCode.toDataURL(setupHref);
		secretKey = totpSecret.secretKey;
		step = 'setup';
	}

	async function copyKey(): Promise<void> {
		copyOutcome = '';
		try {
			await navigator.clipboard.writeText(secretKey);
			copyOutcome = 'Key copied.';
		} catch {
			copyOutcome = "Your browser didn't copy it. Select the key and copy it.";
		}
	}

	// "I have verified my email address": reads the account's current flag
	// and moves on only when it is set.
	async function handleCheckVerified(): Promise<void> {
		await submission.run(async () => {
			await enrollingUser!.reload();
			if (!enrollingUser!.emailVerified) {
				return [{ message: UNVERIFIED_EMAIL }];
			}
			// The cached token still says email_verified: false.
			await enrollingUser!.getIdToken(true);
			await openEnrollmentSession(enrollingUser!);
		}, orServiceProblem);
	}

	let resendNotice = $state('');
	async function handleResendVerification(): Promise<void> {
		resendNotice = '';
		await submission.run(async () => {
			const response = await apiFetchWithSession(...routeRequest('POST /api/staff/verify-email/request', {}));
			if (!response.ok) return [{ message: await refusalMessage(response) }];
			resendNotice = `We've sent a new verification link to ${email}.`;
		}, orServiceProblem);
	}

	/*
	 * The POST every enrollment-finish attempt runs, first unconfirmed and
	 * then -- if #816's cross-population check refuses it -- again with
	 * X-Confirmed, on the same idToken.
	 */
	async function postFinishEnrollment(idToken: string, isConfirmed: boolean) {
		const [path, init] = routeRequest(
			'POST /api/staff/mfa',
			{},
			{
				credentials: 'include',
				headers: { Authorization: `Bearer ${idToken}`, ...(isConfirmed && { 'X-Confirmed': 'true' }) }
			}
		);
		return fetch(`${apiBaseURL()}${path}`, init);
	}

	async function handleCodeSubmit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submission.run(async () => {
			if (code.trim() === '') {
				return [{ message: 'Enter the 6-digit code from your authenticator app', targetId: codeId }];
			}

			const assertion = TotpMultiFactorGenerator.assertionForEnrollment(totpSecret!, code);
			await multiFactor(enrollingUser!).enroll(assertion, 'Authenticator app');

			/*
			 * #613/#169's own discipline, repeated here per #606's brief: the
			 * SDK's cached token predates the claim `enroll()` just added, so
			 * the BFF must be handed a freshly minted one or it reads a token
			 * that does not show the second factor yet.
			 */
			pendingIdToken = await enrollingUser!.getIdToken(true);

			const response = await postFinishEnrollment(pendingIdToken, false);

			if (response.ok) {
				await signOut(getFirebaseAuth());
				await onEnrolled();
				return;
			}

			if (response.status === 400) {
				/*
				 * Decision 4: the post-enrollment token turned out not to carry
				 * the claim yet. This is expected fallback plumbing, not a
				 * form refusal -- the ordinary sign-in flow's TOTP challenge
				 * mints a session that does show it.
				 */
				await signOut(getFirebaseAuth());
				await goto(resolve('/(signed-out)/login'));
				return;
			}

			// #816: a live portal session in this browser is not a form
			// refusal -- nothing is wrong with the code she entered, and the
			// same finish sent again with X-Confirmed goes through. Keep the
			// JS SDK signed in for that retry.
			const refusal = await refusalOrConfirmable(response);
			if (refusal.kind === 'confirmable') {
				signOutWarning = refusal.message;
				step = 'confirm-sign-out';
				return;
			}
			return refusal.errors;
		}, (refusal) => (Array.isArray(refusal) ? refusal : [totpCodeRefusal(refusal, codeId)]));
	}

	/*
	 * #816's press-through: the same enrollment finish, sent again with
	 * X-Confirmed, on the same freshly-minted idToken.
	 */
	async function handleConfirmSignOut(): Promise<void> {
		await submission.run(async () => {
			const response = await postFinishEnrollment(pendingIdToken, true);
			if (response.ok) {
				tellOtherTabs('started');
				await signOut(getFirebaseAuth());
				await onEnrolled();
				return;
			}
			const message = await refusalMessage(response);
			step = 'setup';
			return [{ message }];
		}, orServiceProblem);
	}

	/*
	 * Backing out of #816's warning. Nothing was minted, so she is back on
	 * step two with the same secret and QR code -- and the portal session
	 * she chose to keep is untouched. The just-enrolled TOTP factor is
	 * left in place: Identity Platform, not this screen, owns undoing an
	 * enrollment, and re-submitting the same code finishes what only the
	 * mint was waiting on.
	 */
	function handleCancelSignOut(): void {
		signOutWarning = undefined;
		step = 'setup';
	}
</script>

{#snippet cancel()}
	{#if onCancel}
		<Button type="button" label="Cancel" variant="secondary" disabled={submission.isSubmitting} onClick={onCancel} />
	{/if}
{/snippet}

{#if step === 'password'}
	<!-- `novalidate`: the page refuses the submit, not the browser (#467). -->
	<!-- typed-work:ignore: a password is never kept on a device -->
	<StackedForm onSubmit={handlePasswordSubmit} {onCancel}>
		<stack-l space="var(--space-related)">
			<Text text="It keeps your Clients' records private if someone gets your password. An Owner needs it to download or delete those records." />
			<Text text="The code comes from an authenticator app on your phone. Two free ones are Google Authenticator and Microsoft Authenticator, in the App Store or Google Play. If you don't have one, install it now." />
			<Text text="We ask for your password again so that only you can change how you sign in." />
		</stack-l>
		<PasswordField id={passwordId} value={password} onInput={(value) => (password = value)} error={submission.errorFor(passwordId)} />
		<FormActions {cancelHref}>
			<Button type="submit" label="Continue" loading={submission.isSubmitting} />
			{@render cancel()}
		</FormActions>
	</StackedForm>
{:else if step === 'verify-email'}
	<!--
		#1504: verification comes before enrollment. Nothing here is a
		field -- both presses are deliberate acts, so no form.
	-->
	<Heading level={headingLevel} text="Verify your email address first" focusOnAppearing />
	<Text text="We sent a link to {email}. Open it, then come back and press the button." />
	{#if resendNotice}
		<Notice variant="status" message={resendNotice} />
	{/if}
	<FormActions {cancelHref}>
		<Button
			type="button"
			label="I have verified my email address"
			loading={submission.isSubmitting}
			onClick={handleCheckVerified}
		/>
		<Button
			type="button"
			label="Send a new verification link"
			variant="secondary"
			onClick={handleResendVerification}
		/>
		{@render cancel()}
	</FormActions>
{:else if step === 'confirm-sign-out'}
	<!--
		#816: the warning goes on the button that acts, not on a screen
		of its own -- see the sign-in page's own copy of this pattern.
		Her code is already accepted, so there is nothing to re-render
		here but the consequence and the two ways out of it.
	-->
	<ContinueWithWarning
		warning={signOutWarning}
		loading={submission.isSubmitting}
		onClick={handleConfirmSignOut}
		onCancel={handleCancelSignOut}
	/>
{:else}
	<!-- typed-work:ignore: a sign-in code is never kept on a device -->
	<StackedForm onSubmit={handleCodeSubmit} {onCancel}>
		<stack-l space="var(--space-related)">
			<Heading level={headingLevel} variant="section" text="On a computer" focusOnAppearing />
			<Text text="Open the authenticator app on your phone, add an account, and point the camera at this QR code." />
			<img
				src={qrCodeDataUrl}
				alt="QR code for setting up two-factor authentication in an authenticator app"
				width="200"
				height="200"
				class="qr"
			/>
		</stack-l>
		<stack-l space="var(--space-related)">
			<Heading level={headingLevel} variant="section" text="On the phone with the app" />
			<Link href={setupHref} label="Add DoulaCloud to the app" />
			<Text text="If nothing opens, copy this key. In the app, add an account and choose to enter a setup key." />
			<!--
				Selectable plain text, not an input: a person enrolling on the
				same device she is reading the screen on cannot scan her own
				screen, so this is the one alternative path -- #606's own AC.
			-->
			<p><code class="key">{secretKey}</code></p>
			<Button type="button" variant="secondary" label="Copy key" onClick={copyKey} />
			<div aria-live="polite">{#if copyOutcome}<Text text={copyOutcome} />{/if}</div>
		</stack-l>
		<stack-l space="var(--space-related)">
			<Heading level={headingLevel} variant="section" text="Then enter the code" />
			<Text text="The app now shows a 6-digit code for DoulaCloud. It changes every 30 seconds, and you'll enter a new one each time you sign in." />
		</stack-l>
		<TotpCodeField id={codeId} value={code} onInput={(value) => (code = value)} error={submission.errorFor(codeId)} />
		{#if session?.soleOwner}
			<Text text="You're the only Owner, so nobody else can let you back in if you lose your phone. Once this is on, get your recovery codes from Your account and keep them somewhere safe." />
		{:else if session && session.memberships.length > 0}
			<Text text="If you lose your phone, {isOwner ? 'another Owner' : 'an Owner or Admin'} at your Practice can let you back in." />
		{/if}
		<FormActions {cancelHref}>
			<Button type="submit" label="Confirm and turn on" loading={submission.isSubmitting} />
			{@render cancel()}
		</FormActions>
	</StackedForm>
{/if}

<style>
	@layer components {
		/* The code is drawn dark on its own white, so it scans in dark mode too. */
		.qr {
			display: block;
			max-inline-size: 100%;
			block-size: auto;
			border-radius: var(--radius-field);
		}

		.key {
			display: block;
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
			font-size: var(--text-body-size);
			overflow-wrap: anywhere;
			user-select: all;
		}
	}
</style>
