<script lang="ts">
	/*
	 * TOTP enrollment (#606). Reached two ways: driven here by
	 * `apiFetchWithSession`'s `MFA_REQUIRED` redirect (#lib/api.js), with
	 * `returnTo` naming the Practice-scoped page that refused her, or
	 * navigated to voluntarily from account settings, hours into an
	 * ordinary session, with no `returnTo` at all.
	 *
	 * Decision 2 (issue #606's triage brief) settles the sign-out
	 * collision #149 and this ticket both have a claim on: enrollment
	 * always re-authenticates rather than ever assuming the browser holds
	 * a live client-side Identity Platform sign-in. That holds on both
	 * entry points -- the BFF session cookie #149 signs out from under is
	 * a different thing from the JS SDK's own signed-in user, and by the
	 * time either kind of visit reaches this screen the SDK has already
	 * been signed out (#149 fires right after every session exchange this
	 * app makes). So step one always asks for the password again; there is
	 * no branch on `getFirebaseAuth().currentUser` to skip it.
	 *
	 * The shell around it is the `(signed-out)` group's (#1114), not a
	 * layout of this route's own: the person here holds a live Staff
	 * session that has not cleared MFA, so there is no chosen Practice
	 * for a Staff bar to name and no Practice-scoped destination she can
	 * reach until she enrolls. That group's own layout comment carries the
	 * full reasoning.
	 *
	 * Two steps, never rendered together, the same shape `accept-invite`
	 * already uses for its own two-step form: step one re-authenticates
	 * and opens an enrollment session with Identity Platform, step two
	 * shows the QR code and secret and asks for the code it produces.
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
	import { page } from '#lib/appState.svelte.js';
	import { getFirebaseAuth } from '#lib/firebase.js';
	import { apiBaseURL, apiFetchWithSession, probeSession } from '#lib/api.js';
	import { tellOtherTabs } from '#lib/sessionChannel.js';
import { routeRequest } from '#lib/bffRoute.js';
	import { readReturnTo } from '#lib/returnTo.js';
	import {
		isUnverifiedEmail,
		passwordReauthRefusal,
		refusalMessage,
		refusalOrConfirmable,
		totpCodeRefusal,
		UNVERIFIED_EMAIL
	} from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem } from '#lib/formSubmission.svelte.js';
	import type { SessionInfo } from '#lib/landing.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SignOutConfirmation from '#lib/components/molecules/SignOutConfirmation.svelte';
	import PasswordField from '#lib/components/molecules/PasswordField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import TotpCodeField from '#lib/components/molecules/TotpCodeField.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';

	const passwordId = 'mfa-enroll-password';
	const codeId = 'mfa-enroll-code';

	// #816: this two-step form has no single Continue button to hang
	// #610's cross-population warning on, so it hangs on step two's own
	// final submit -- "Confirm and turn on" is the deliberate press that
	// mints a session, the same reasoning the sign-in page's Continue
	// button uses.
	let step = $state<'password' | 'verify-email' | 'setup' | 'confirm-sign-out'>('password');
	let email = $state('');
	let password = $state('');
	let code = $state('');
	const submission = new FormSubmission();
	let qrCodeDataUrl = $state('');
	let secretKey = $state('');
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
		sessionProbe = probeSession('GET /api/staff/session');
		const session = await sessionProbe;
		if (!session) {
			await goto(resolve('/(signed-out)/login'));
			return;
		}
		email = session.email;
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

	// SvelteKit 3's `goto` rejects a path that no route answers, where
	// SvelteKit 2 rendered the 404 page. `returnTo` comes off the URL, so a
	// stale or hand-edited one must not leave a person who has just enrolled
	// on this screen with a failure: it lands on the root, as no `returnTo`
	// does.
	async function landAfterEnrollment(): Promise<void> {
		const returnTo = readReturnTo(page.url);
		if (returnTo) {
			try {
				await goto(returnTo);
				return;
			} catch {
				// Falls through to the root.
			}
		}
		await goto(resolve('/(signed-out)'));
	}

	async function handlePasswordSubmit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await submission.run(async () => {
			if (password === '') {
				return [{ message: 'Enter your password', targetId: passwordId }];
			}

			const session = await sessionProbe;
			if (!session) return;

			const credential = await signInWithEmailAndPassword(getFirebaseAuth(), session.email, password);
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
			const session = await multiFactor(user).getSession();
			totpSecret = await TotpMultiFactorGenerator.generateSecret(session);
		} catch (error) {
			if (!isUnverifiedEmail(error)) throw error;
			step = 'verify-email';
			return;
		}
		qrCodeDataUrl = await QRCode.toDataURL(totpSecret.generateQrCodeUrl(email, 'DoulaCloud'));
		secretKey = totpSecret.secretKey;
		step = 'setup';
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
				await landAfterEnrollment();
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
				await landAfterEnrollment();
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

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet content()}
	{#if step === 'password'}
		<!-- `novalidate`: the page refuses the submit, not the browser (#467). -->
		<StackedForm onSubmit={handlePasswordSubmit}>
			<Text text="Confirm your password to set up an authenticator app." />
			<PasswordField id={passwordId} value={password} onInput={(value) => (password = value)} error={submission.errorFor(passwordId)} />
			<Button type="submit" label="Continue" loading={submission.isSubmitting} />
		</StackedForm>
	{:else if step === 'verify-email'}
		<!--
			#1504: verification comes before enrollment. Nothing here is a
			field -- both presses are deliberate acts, so no form.
		-->
		<Heading level={2} text="Verify your email address first" />
		<Text text="We sent a link to {email}. Open it, then come back and press the button." />
		{#if resendNotice}
			<Notice variant="status" message={resendNotice} />
		{/if}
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
	{:else if step === 'confirm-sign-out'}
		<!--
			#816: the warning goes on the button that acts, not on a screen
			of its own -- see the sign-in page's own copy of this pattern.
			Her code is already accepted, so there is nothing to re-render
			here but the consequence and the two ways out of it.
		-->
		<SignOutConfirmation
			warning={signOutWarning ?? ''}
			isSubmitting={submission.isSubmitting}
			onConfirm={handleConfirmSignOut}
			onCancel={handleCancelSignOut}
		/>
	{:else}
		<StackedForm onSubmit={handleCodeSubmit}>
			<Text
				text="Scan this QR code with an authenticator app, such as Google Authenticator or 1Password."
			/>
			<img
				src={qrCodeDataUrl}
				alt="QR code for setting up two-factor authentication in an authenticator app"
				width="200"
				height="200"
				class="qr"
			/>
			<Text text="Can't scan the code? Enter this key into your authenticator app instead:" />
			<!--
				Selectable plain text, not an input: a person enrolling on the
				same device she is reading the screen on cannot scan her own
				screen, so this is the one alternative path -- #606's own AC.
			-->
			<p><code class="key">{secretKey}</code></p>
			<TotpCodeField id={codeId} value={code} onInput={(value) => (code = value)} error={submission.errorFor(codeId)} />
			<Button type="submit" label="Confirm and turn on" loading={submission.isSubmitting} />
		</StackedForm>
	{/if}
{/snippet}

<EntryPage
	title="Set up two-factor authentication"
	backHref={readReturnTo(page.url) ?? resolve('/(signed-out)')}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	{content}
/>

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
