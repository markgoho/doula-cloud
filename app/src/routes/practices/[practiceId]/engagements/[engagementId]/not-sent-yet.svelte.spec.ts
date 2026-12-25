/*
 * A Client's Visits and Messages with what this device has not sent laid over them
 * (#1933), in the sections and the pane that draw them.
 */
import { createRawSnippet } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { forgetUnsentWrites, unsentState, type UnsentKind, type UnsentWrite } from '#lib/unsentWrites.svelte.js';
import '#lib/styles/app.css';
import VisitsPaneComponent from './VisitsPane.svelte';
import type { Properties as VisitsPaneProperties } from './VisitsPane.types.js';
import { MessagesSection } from './messagesSection.svelte.js';
// jscpd:ignore-start -- the sibling Engagement specs' mock preamble: vi.mock is hoisted per file, so each spec writes its own
import { toPageState } from '../../../../routeFixture.js';
import { fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { fromStaff, messagesScreen, threadMessage, threadResponse } from '#testing/messagesSection.js';
import { sectionFacts } from '#testing/sectionFacts.js';
import { loadedVisitsSection, visitOf } from '#testing/visitsSection.js';
import { detail } from './page.fixture.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();
// jscpd:ignore-end

const VisitsPane = componentOf<VisitsPaneProperties>(VisitsPaneComponent);
const reference = { practiceId: 'practice-1', engagementId: 'engagement-1' };

function written(kind: UnsentKind, visitId: string | undefined, body: object, more: Partial<UnsentWrite> = {}): UnsentWrite {
	return { ...reference, id: `write:${kind}-1`, kind, visitId, path: '', method: 'POST', body: JSON.stringify(body), at: '2026-12-20T15:00:00Z', ...more };
}

const coming = visitOf('coming', { scheduledAt: '2099-12-22T18:00:00Z', type: 'birth' });

async function visits(...writes: UnsentWrite[]) {
	await testPage.viewport(1280, 900);
	const arranged = await loadedVisitsSection({ first: { upcoming: [coming], next: coming } });
	unsentState.writer = { staffId: 'staff-2', name: 'Jordan Reyes' };
	unsentState.writes = writes;
	await render(VisitsPane, {
		section: arranged.section,
		session: { ...session, roles: ['owner', 'doula'], timezone: 'America/New_York', onCallChangesAt: '08:00' },
		reference,
		doulas: [
			{ staffId: 'staff-2', name: 'Jordan Reyes', employmentType: 'employee', nameable: true },
			{ staffId: 'staff-3', name: 'Sasha Bell', employmentType: 'employee', nameable: true }
		],
		onBirth: ['staff-1'],
		rosterError: '',
		isClientErased: false,
		isCareEnded: false,
		missingLengths: [],
		erasedBecause: () => '',
		loadFailure: createRawSnippet(() => ({ render: () => '<p>failed</p>' }))
	});
	return arranged;
}

beforeEach(() => apiFetchWithSession.mockReset());
afterEach(forgetUnsentWrites);

describe('the Visits', () => {
	it('show one added here as not sent yet, with no type and nobody to give it to', async () => {
		const { section } = await visits(
			written('visit', 'unsent-1', { scheduledAt: '2099-12-01T15:00:00Z' }),
			{ ...written('visit', 'unsent-2', { staffId: 'staff-3' }), id: 'write:visit-2' }
		);

		await expect.element(testPage.getByText('Not sent yet').first()).toBeVisible();
		await expect.element(testPage.getByText(/^Jordan Reyes/)).toBeVisible();
		await expect.element(testPage.getByText(/^Sasha Bell/)).toBeVisible();
		expect(section.line).toMatchObject({ words: expect.stringContaining('Dec 1') as string });
		expect(testPage.getByRole('button', { name: /^Reassign/ }).elements()).toHaveLength(1);
	});

	it('lead to the choice where somebody else changed the same thing', async () => {
		await visits(written('notes', 'coming', { notes: 'Mine' }, { problem: { kind: 'changed', now: { notes: 'Theirs' } } }));

		await expect
			.element(testPage.getByRole('link', { name: 'Not sent. Choose what to do' }))
			.toHaveAttribute('href', '/practices/practice-1/not-sent');
	});

	const slept = written('notes', 'coming', { notes: 'Slept well' });

	it('say a change is kept on this device where it was not sent, then saved once it is', async () => {
		await visits();
		apiFetchWithSession.mockImplementation(async () => {
			unsentState.kept += 1;
			unsentState.writes = [slept];
			return jsonResponse({});
		});

		await testPage.getByRole('button', { name: /^Change the Visit/ }).click();
		await testPage.getByLabelText('Notes').fill('Slept well');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByText('Kept on this device, not sent yet')).toBeVisible();
		await expect.element(testPage.getByText('Slept well')).toBeVisible();

		unsentState.writes = [{ ...slept, sent: { turn: 1, answer: {} } }];

		await expect.element(testPage.getByText(/Visit saved: /)).toBeVisible();
		await expect.element(testPage.getByText(/Visit saved: /)).not.toHaveFocus();
	});

	const refused = { ...slept, problem: { kind: 'refused', words: 'That is too long.', canAllow: false } } as const;

	async function keepSlept() {
		await visits();
		apiFetchWithSession.mockImplementation(async () => {
			unsentState.kept += 1;
			unsentState.writes = [slept];
			return jsonResponse({});
		});
		await testPage.getByRole('button', { name: /^Change the Visit/ }).click();
		await testPage.getByLabelText('Notes').fill('Slept well');
		await testPage.getByRole('button', { name: 'Save changes' }).click();
		await expect.element(testPage.getByText('Kept on this device, not sent yet')).toBeVisible();
	}

	it('open the form again, with what was typed and why, where a slow save is refused (#4763)', async () => {
		await keepSlept();

		unsentState.writes = [refused];

		await expect.element(testPage.getByText('That is too long.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Notes')).toHaveValue('Slept well');
		expect(unsentState.writes).toEqual([]);
	});

	it('leave another form open, and lead to the choice, where a slow save is refused', async () => {
		await keepSlept();
		await testPage.getByRole('button', { name: /^Reassign/ }).click();

		unsentState.writes = [refused];

		await expect.element(testPage.getByRole('link', { name: 'Not sent. Choose what to do' })).toBeVisible();
		expect(testPage.getByText('That is too long.').elements()).toHaveLength(0);
	});

	it('say nothing over another form once the slow save is sent', async () => {
		await keepSlept();
		await testPage.getByRole('button', { name: /^Reassign/ }).click();

		unsentState.writes = [{ ...slept, sent: { turn: 1, answer: {} } }];

		await expect.element(testPage.getByText('Not sent yet', { exact: true })).not.toBeInTheDocument();
		expect(testPage.getByText(/Visit saved: /).elements()).toHaveLength(0);
	});
});

describe('the Messages', () => {
	it('end with the one not sent yet, once', async () => {
		apiFetchWithSession.mockImplementation(async (_path: string, init?: RequestInit) => {
			if (init?.method !== 'POST') return threadResponse([threadMessage(1), fromStaff(2)]);
			unsentState.writes = [written('message', undefined, { body: 'On my way' })];
			return jsonResponse({ messageId: 'unsent-1', body: 'On my way' }, 201);
		});
		const { facts } = sectionFacts(detail);
		const section = new MessagesSection(messagesScreen({ facts }));
		await section.load();

		await section.send('On my way', undefined);

		expect(section.messages.map(({ body }) => body)).toEqual(['Thread message 2', 'On my way']);
		expect(section.isEmpty).toBe(false);
	});
});
