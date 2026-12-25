import { afterEach, describe, expect, it, vi } from 'vitest';
import { postAct } from './act.ts';
import { readNotices, recordNoticeSent } from './clearinghouseNotices.ts';
import { readConnectorKey, sendConnectorKey, sendConnectorKeyOff } from './connector.ts';
import { readDormantPractices } from './dormantPractices.ts';
import { readFeedback, readFeedbackPiece } from './feedback.ts';
import {
	readFlag,
	readFlags,
	readSegment,
	readSegments,
	sendFlagEveryone,
	sendFlagPractice,
	sendFlagSegment,
	sendSegment,
	sendSegmentDeletion,
	sendSegmentName,
	sendSegmentPractice
} from './flags.ts';
import { readForTestingCheck, sendForTesting } from './forTesting.ts';
import { readDeletionCheck, sendDeletion } from './practiceDeletion.ts';
import { readFoundingGrantCheck, sendFoundingGrant } from './foundingGrant.ts';
import { readLegalVersionCheck, readLegalVersions, sendLegalPublication } from './legalVersions.ts';
import { readMonthlyCredits } from './monthlyCredits.ts';
import { readOperatorLog } from './operatorLog.ts';
import { sendSignupAddress } from './signupAllowlist.ts';
import { askNewPasskey, readPasskeys, sendPasskeyRemoval, signInWithPasskey, stepUpWithPasskey } from './passkeys.ts';
import { readPractices } from './practices.ts';
import { readSecondFactorCheck, sendSecondFactorClear } from './secondFactor.ts';
import { endSession, exchangeToken, readSession } from './session.ts';
import { findStaff } from './staffLookup.ts';
import { readSystem } from './system.ts';

const calls: [string, () => Promise<unknown>][] = [
	['postAct', () => postAct(['/api/acts', { method: 'POST', credentials: 'include' }], 'key')],
	['readNotices', () => readNotices()],
	['recordNoticeSent', () => recordNoticeSent({ id: 'n1', change: 'withdrawn' }, 'key')],
	['readConnectorKey', () => readConnectorKey()],
	['sendConnectorKey', () => sendConnectorKey('key')],
	['sendConnectorKeyOff', () => sendConnectorKeyOff('key')],
	['readDormantPractices', () => readDormantPractices(undefined)],
	['readFeedback', () => readFeedback('all', undefined)],
	['readFeedbackPiece', () => readFeedbackPiece('f1')],
	['readFoundingGrantCheck', () => readFoundingGrantCheck('p1')],
	['readFlags', () => readFlags()],
	['readFlag', () => readFlag('example')],
	['sendFlagEveryone', () => sendFlagEveryone('example', true, 'key')],
	['sendFlagPractice', () => sendFlagPractice('example', 'p1', true, 'key')],
	['sendFlagSegment', () => sendFlagSegment('example', 's1', true, 'key')],
	['readSegments', () => readSegments()],
	['readSegment', () => readSegment('s1')],
	['sendSegment', () => sendSegment('Founding', 'key')],
	['sendSegmentName', () => sendSegmentName('s1', 'Founding', 'key')],
	['sendSegmentPractice', () => sendSegmentPractice('s1', 'p1', true, 'key')],
	['sendSegmentDeletion', () => sendSegmentDeletion('s1', 'key')],
	['readForTestingCheck', () => readForTestingCheck('p1')],
	['sendForTesting', () => sendForTesting('p1', true, 'key')],
	['readDeletionCheck', () => readDeletionCheck('p1')],
	['sendDeletion', () => sendDeletion('p1', 'key')],
	['sendFoundingGrant', () => sendFoundingGrant('p1', 'key')],
	['readLegalVersions', () => readLegalVersions()],
	['readLegalVersionCheck', () => readLegalVersionCheck('terms', '2026-12-01')],
	['sendLegalPublication', () => sendLegalPublication('terms', '2026-12-01', 'key')],
	['readMonthlyCredits', () => readMonthlyCredits(undefined)],
	['readOperatorLog', () => readOperatorLog(undefined)],
	['sendSignupAddress', () => sendSignupAddress('a@example.test', false, 'key')],
	['askNewPasskey', () => askNewPasskey()],
	['readPasskeys', () => readPasskeys()],
	['sendPasskeyRemoval', () => sendPasskeyRemoval('k1', 'key')],
	['signInWithPasskey', () => signInWithPasskey()],
	['stepUpWithPasskey', () => stepUpWithPasskey()],
	['readPractices', () => readPractices('live', undefined)],
	['readSecondFactorCheck', () => readSecondFactorCheck('s1')],
	['sendSecondFactorClear', () => sendSecondFactorClear('s1', 'key')],
	['exchangeToken', () => exchangeToken('token')],
	['readSession', () => readSession()],
	['endSession', () => endSession()],
	['findStaff', () => findStaff('a@example.test')],
	['readSystem', () => readSystem()]
];

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a read or send given no fetcher', () => {
	it.each(calls)('%s uses the browser’s fetch', async (_name, call) => {
		const browserFetch = vi.fn<typeof fetch>(async () => Response.json({}));
		vi.stubGlobal('fetch', browserFetch);

		await Promise.allSettled([call()]);

		expect(browserFetch).toHaveBeenCalledOnce();
		expect(browserFetch.mock.calls[0]?.[0]).toMatch(/^\/api\//);
	});
});
