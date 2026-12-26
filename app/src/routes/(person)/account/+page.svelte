<script lang="ts">
	/*
	 * Your account: one screen, per person, not per Practice (#437).
	 *
	 * A Staff member's work state is one fact about one person, however many
	 * Practices they work at, and so are a name, an NPI and a login. A screen
	 * at /practices/[practiceId]/profile would show a global value inside a
	 * per-Practice frame, and a person who corrected it there would have every
	 * reason to believe they had corrected it only for that Practice. The
	 * route sits at the top level instead, where the value's reach and the
	 * screen's reach are the same shape. The way in is the account menu, which
	 * every signed-in Staff screen carries, since a Doula has no roster access.
	 *
	 * ## Who you are on the left, the rest beside it
	 *
	 * The picture, the name and what else is said about the person are one
	 * card, and everything else is wide rows in groups. Every change opens
	 * over the page (ADR-0077), and the row then says that it is saved. A
	 * dialog holds one quick act with no more than two fields; picking from a
	 * list, or more than one step, is a drawer. Deleting the login is last and
	 * apart, in the Danger Zone.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { formatPhoneNumber } from '#lib/contactDetails.js';
	import { formatInstant } from '#lib/dates.js';
	import { requestVerificationLink } from '#lib/emailVerification.js';
	import { RefusalError, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { decideLanding, type SessionInfo } from '#lib/landing.js';
	import { hasMedicaidBilling } from '#lib/medicaidBilling.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { membershipSummary } from '#lib/roles.js';
	import { workStateName, workStateReportedOn } from '#lib/workStates.js';
	// A person's own account spans Practices, so a date is read in their own zone.
	import { readerTimeZone } from '#lib/zonedTime.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import ListPage from '#lib/components/templates/ListPage.svelte';
	import { loadAccountSession, resetAccountSession } from '../session.svelte.js';
	import CredentialsForm from './CredentialsForm.svelte';
	import DeleteAccount from './DeleteAccount.svelte';
	import DeviceNotifications from './DeviceNotifications.svelte';
	import EmailForm from './EmailForm.svelte';
	import NameForm from './NameForm.svelte';
	import OwnPicture from './OwnPicture.svelte';
	import PhoneForm from './PhoneForm.svelte';
	import RecoveryCodes from './RecoveryCodes.svelte';
	import SetUpTwoFactor from './SetUpTwoFactor.svelte';
	import TurnOffTwoFactor from './TurnOffTwoFactor.svelte';
	import WorkStateForm from './WorkStateForm.svelte';

	type Panel = 'name' | 'phone' | 'email' | 'factorOff' | 'workState' | 'credentials' | 'factorOn' | 'codes' | 'delete';

	interface Row extends SummaryListRow {
		key: string;
		/**
		A line under the value that dates it.
		*/
		dated?: string;
		href?: string;
		act?: { label: string; panel: Panel };
	}

	const account = new PageRead();
	let person = $state.raw<SessionInfo>();
	// Unknown until it is read, and then said only where it isn't.
	let isEmailVerified = $state<boolean>();

	let panel = $state<Panel>();
	// The row whose button opened the panel, and what a row says of the act just done from it.
	let openedFrom = '';
	let said = $state<{ key: string; words: string }>();

	const panelState = (name: Panel) => ({
		get open() {
			return panel === name;
		},
		set open(isOpen: boolean) {
			if (!isOpen) close(name);
		}
	});
	const at = {
		name: panelState('name'),
		phone: panelState('phone'),
		email: panelState('email'),
		factorOff: panelState('factorOff'),
		workState: panelState('workState'),
		credentials: panelState('credentials'),
		factorOn: panelState('factorOn'),
		codes: panelState('codes'),
		delete: panelState('delete')
	};

	function open(key: string, name: Panel) {
		openedFrom = key;
		said = undefined;
		panel = name;
	}

	function close(name = panel) {
		if (panel === name) panel = undefined;
	}

	const cancel = () => close();

	function keep(change: Partial<SessionInfo>) {
		person = { ...person!, ...change };
		// The layout reads again, so the account menu follows a new name.
		resetAccountSession();
	}

	function onSaved(change: Partial<SessionInfo>, words = 'Saved') {
		keep(change);
		said = { key: openedFrom, words };
		close();
	}

	function onEmailSaved(change: Partial<SessionInfo>, words?: string) {
		onSaved({ ...change, emailChangedAt: new Date().toISOString() }, words);
		isEmailVerified = false;
	}

	let isSendingLink = $state(false);
	let linkRefusal = $state('');

	async function sendLink() {
		said = undefined;
		linkRefusal = '';
		isSendingLink = true;
		linkRefusal = await requestVerificationLink(apiFetchWithSession);
		if (!linkRefusal) said = { key: 'email', words: 'Link sent' };
		isSendingLink = false;
	}

	async function readAccount() {
		const result = await loadAccountSession();
		// 404 means the verified identity has no staff row behind it: signed
		// in, but nobody here yet, so there is nothing to offer a change to.
		if (!result.ok) throw new RefusalError(result.message);
		person = result.session;
		void readVerified();
	}

	async function readVerified() {
		try {
			const response = await apiFetchWithSession(...routeRequest('GET /api/staff/identity', {}));
			if (response.ok) ({ emailVerified: isEmailVerified } = await readRoute('GET /api/staff/identity', response));
		} catch {
			// The row then says nothing about it.
		}
	}

	onMount(() => account.load(readAccount, (error) => (error instanceof RefusalError ? error.message : SERVICE_PROBLEM)));

	/*
	 * The nav says where a person is and is the way back (ADR-0077), except
	 * for a person in several Practices with none chosen, who has no nav.
	 */
	const isChoosing = $derived(person !== undefined && decideLanding(person).type === 'picker');

	// The registration is the person's, not one Practice's: any of their Practices' routes makes it.
	const device = $derived.by(() => {
		if (!person) return;
		const { memberships, lastPracticeId, staffId } = person;
		const membership = memberships.find(({ practiceId }) => practiceId === lastPracticeId) ?? memberships[0];
		return membership && { staffId, practiceId: membership.practiceId };
	});

	const changeOrAdd = (value: string, name: Panel) => ({ label: value ? 'Change' : 'Add', panel: name });

	const aboutRows = $derived.by((): Row[] => {
		if (!person) return [];
		const { firstName, lastName, phone, workState, workStateReportedAt } = person;
		return [
			{ key: 'name', label: 'Name', value: `${firstName} ${lastName}`, changes: 'name', act: { label: 'Change', panel: 'name' } },
			{ key: 'phone', label: 'Phone number', value: formatPhoneNumber(phone), changes: 'phone number', act: changeOrAdd(phone, 'phone') },
			{
				key: 'workState',
				label: 'Where you work',
				value: workStateName(workState),
				// The reported date is the only sign of how old the answer is (#437).
				dated: workStateReportedAt ? `Last confirmed ${workStateReportedOn(workStateReportedAt, readerTimeZone())}` : undefined,
				changes: 'where you work',
				act: changeOrAdd(workState, 'workState')
			}
		];
	});

	const signInRows = $derived.by((): Row[] => {
		if (!person) return [];
		const { email, emailChangedAt, secondFactor, soleOwner } = person;
		return [
			{
				key: 'email',
				label: 'Email address',
				value: email,
				dated: emailChangedAt ? `Changed ${formatInstant(emailChangedAt, readerTimeZone())}` : undefined,
				changes: 'email address',
				act: { label: 'Change', panel: 'email' },
				isDetailShown: linkRefusal !== ''
			},
			{
				key: 'factor',
				label: 'Two-factor authentication',
				value: secondFactor ? 'On' : 'Off',
				changes: 'two-factor authentication',
				act: secondFactor ? { label: 'Turn off', panel: 'factorOff' } : { label: 'Set up', panel: 'factorOn' }
			},
			// Everyone else has an Owner who can let them back in, and holds none (#615, #1531).
			...(soleOwner && secondFactor
				? [
						{
							key: 'codes',
							label: 'Recovery codes',
							value: '',
							changes: 'recovery codes',
							act: { label: 'Get a new set', panel: 'codes' as const }
						}
					]
				: [])
		];
	});

	const insuranceRows = $derived.by((): Row[] => {
		if (!person) return [];
		const { npi, certification, memberships, staffId } = person;
		return [
			{ key: 'npi', label: 'NPI', value: npi, changes: 'NPI', act: changeOrAdd(npi, 'credentials') },
			{ key: 'certification', label: 'Certification', value: certification, changes: 'certification', act: changeOrAdd(certification, 'credentials') },
			// One for each Practice they work at as a doula (#3468) that has Medicaid billing on (#4608).
			...memberships
				.filter((membership) => membership.roles.includes('doula') && hasMedicaidBilling(membership))
				.map(({ practiceId, practiceName }) => ({
					key: practiceId,
					label: 'Program enrollments',
					value: practiceName,
					href: resolve('/practices/[practiceId]/staff/[staffId]/program-enrollments', { practiceId, staffId })
				}))
		];
	});

	const practiceRows = $derived.by((): Row[] =>
		(person?.memberships ?? []).map(({ practiceId, practiceName, roles, employmentType }) => ({
			key: practiceId,
			label: practiceName,
			value: membershipSummary(roles, employmentType)
		}))
	);

	const deviceRows: Row[] = [{ key: 'notifications', label: 'Notifications', value: '' }];
</script>

{#snippet value(row: Row)}
	{#if row.key === 'notifications' && device}
		<DeviceNotifications {device} />
	{:else if row.href}
		<Link href={row.href} label={row.value} />
	{:else if row.value}
		{row.value}
		{#if row.key === 'email' && isEmailVerified === false}
			<div class="acts">
				<Badge label="Not verified" variant="warning" />
				<Button variant="link" label="Send a new link" loading={isSendingLink} onClick={sendLink} />
			</div>
		{/if}
		{#if row.dated}
			<Text text={row.dated} step="meta" tone="muted" />
		{/if}
	{/if}
{/snippet}

{#snippet action(row: Row, describedBy: string)}
	{#if row.act}
		{@const { label, panel: name } = row.act}
		<span class="acts">
			<Button variant="link" {label} {describedBy} onClick={() => open(row.key, name)} />
			<span class="said" role="status">
				{#if said?.key === row.key}<Icon name="check" size={16} />{said.words}{/if}
			</span>
		</span>
	{/if}
{/snippet}

{#snippet detail()}
	<Notice variant="error" message={linkRefusal} />
{/snippet}

{#snippet group(heading: string, rows: Row[])}
	<section>
		<Heading level={2} variant="card" text={heading} />
		<SummaryList {rows} {value} {action} {detail} isBordered isWide />
	</section>
{/snippet}

{#snippet back()}
	<BackLink href={resolve('/(signed-out)')} label="Back to your Practices" />
{/snippet}

{#snippet content()}
	{#if person}
		<div class="split">
			<div class="card">
				<OwnPicture staffId={person.staffId} version={person.pictureVersion} onSaved={(pictureVersion) => keep({ pictureVersion })} />
				<SummaryList rows={aboutRows} {value} {action} />
			</div>
			<div class="groups">
				{@render group('Signing in', signInRows)}
				{@render group('Insurance', insuranceRows)}
				<section>
					<Heading level={2} variant="card" text="Practices" />
					<!-- #4864: anyone who works at a Practice can set up one of their own. -->
					<div class="card-body">
						<SummaryList rows={practiceRows} {value} isWide />
						<Link href={resolve('/(signed-out)/signup')} label="Set up another Practice" />
					</div>
				</section>
				{#if device}
					{@render group('This device', deviceRows)}
				{/if}
				<section>
					<Heading level={2} variant="card" text="Danger Zone" />
					<div class="danger">
						<Button variant="destructive" label="Delete your account" onClick={() => open('delete', 'delete')} />
					</div>
				</section>
			</div>
		</div>
	{/if}
{/snippet}

<ListPage title="Your account" intro={isChoosing ? back : undefined} {content} read={account.frame('Loading your account')} />

{#if person}
	<Dialog bind:open={at.name.open} label="Your name">
		{#if panel === 'name'}
			<stack-l space="var(--space-4)">
				<Heading level={2} text="Your name" />
				<NameForm session={person} {onSaved} onCancel={cancel} />
			</stack-l>
		{/if}
	</Dialog>

	<Dialog bind:open={at.phone.open} label="Your phone number">
		{#if panel === 'phone'}
			<stack-l space="var(--space-4)">
				<Heading level={2} text="Your phone number" />
				<PhoneForm session={person} {onSaved} onCancel={cancel} />
			</stack-l>
		{/if}
	</Dialog>

	<Dialog bind:open={at.email.open} label="Your email address">
		{#if panel === 'email'}
			<stack-l space="var(--space-4)">
				<Heading level={2} text="Your email address" />
				<EmailForm session={person} onSaved={onEmailSaved} onCancel={cancel} />
			</stack-l>
		{/if}
	</Dialog>

	<Dialog bind:open={at.factorOff.open} label="Turn off two-factor authentication">
		{#if panel === 'factorOff'}
			<stack-l space="var(--space-4)">
				<Heading level={2} text="Turn off two-factor authentication" />
				<TurnOffTwoFactor email={person.email} onCancel={cancel} />
			</stack-l>
		{/if}
	</Dialog>

	<Drawer
		bind:open={at.workState.open}
		heading="Where you work"
		description="For sales tax on your Practice's Credits, from today."
		initialFocus="first-field"
	>
		{#if panel === 'workState'}
			<WorkStateForm session={person} {onSaved} onCancel={cancel} />
		{/if}
	</Drawer>

	<Drawer
		bind:open={at.credentials.open}
		heading="NPI and certification"
		description="Both are optional, and go on your Superbills."
		initialFocus="first-field"
	>
		{#if panel === 'credentials'}
			<CredentialsForm session={person} {onSaved} onCancel={cancel} />
		{/if}
	</Drawer>

	<Drawer
		bind:open={at.factorOn.open}
		heading="Set up two-factor authentication"
		description="Each time you sign in, you enter your password and then a code from your phone."
	>
		{#if panel === 'factorOn'}
			<SetUpTwoFactor session={person} {onSaved} onCancel={cancel} />
		{/if}
	</Drawer>

	<Drawer
		bind:open={at.codes.open}
		heading="Recovery codes"
		description="They let you back in if you lose your authenticator app. You're the only Owner, so nobody else can."
	>
		{#if panel === 'codes'}
			<RecoveryCodes onClose={cancel} />
		{/if}
	</Drawer>

	<DeleteAccount bind:open={at.delete.open} isBillingOn={person.memberships.some((membership) => hasMedicaidBilling(membership))} />
{/if}

<style>
	@layer components {
		/* The card's column keeps its size until the rows beside it would be
		   under 55% of the page, and then they go under it. */
		.split {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-start;
			gap: var(--space-6);
		}

		.card {
			flex: 1 1 var(--list-column-min);
			display: grid;
			gap: var(--space-2);
			min-inline-size: 0;
			padding: var(--space-6) var(--space-5) var(--space-2);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.groups {
			flex: 999 1 55%;
			display: grid;
			gap: var(--space-6);
			min-inline-size: 0;
		}

		section {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			column-gap: var(--space-2);
		}

		.said {
			display: inline-flex;
			align-items: center;
			gap: var(--space-1);
			color: var(--color-status);
			font-size: var(--text-meta-size);
			font-weight: var(--font-weight-medium);
		}

		.card-body,
		.danger {
			padding: var(--space-4) var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}
	}
</style>
