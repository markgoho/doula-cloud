import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { actionTitle, titledActions } from './activityEntry.js';
import { defined } from '#testing/defined.js';

/*
 * #3624's drift guard for activity titles, read from the write side: every
 * action a write site can record has a title, no title outlives its action,
 * and no title is a sentence.
 */

const appRoot = fileURLToPath(new URL('../../', import.meta.url));
const repoRoot = path.join(appRoot, '..');
const actionsGo = readFileSync(path.join(repoRoot, 'api', 'internal', 'activity', 'actions.go'), 'utf8');
const clientEventsGo = readFileSync(path.join(repoRoot, 'api', 'internal', 'client', 'events.go'), 'utf8');

const TYPED_ACTION = /^\s*(?:const\s+)?Action[A-Za-z0-9]+\s+(EngagementAction|MembershipAction|ClientAction|PracticeAction|ConsultationRequestAction)\s*=\s*"([a-z0-9_]+)"/gm;
const CLIENT_EVENT = /^\s*event[A-Za-z]+\s+eventType\s*=\s*"([a-z0-9_]+)"/gm;

function writeSideActions(): string[] {
	const typed = actionsGo.matchAll(TYPED_ACTION).map((match) => defined(match[2]));
	const clientEvents = clientEventsGo.matchAll(CLIENT_EVENT).map((match) => defined(match[1]));
	return [...new Set([...typed, ...clientEvents])].toSorted((a, b) => a.localeCompare(b));
}

describe('every action has a title (#3624)', () => {
	it('titles exactly the write side, no more and no less', () => {
		expect(writeSideActions().length).toBeGreaterThan(60);
		expect(titledActions()).toEqual(writeSideActions());
	});

	it('keeps every title short, with no full stop and no person named in it', () => {
		const long = titledActions().filter((action) => actionTitle(action).split(' ').length > 5);
		const sentences = titledActions().filter((action) => /[.:;]|\b(the Client|you|her|his|their)\b/i.test(actionTitle(action)));

		expect(long).toEqual([]);
		expect(sentences).toEqual([]);
	});
});
