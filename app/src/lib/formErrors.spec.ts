import { describe, expect, it } from 'vitest';
import {
	authRefusal,
	emailFormatError,
	connectionOr,
	CONNECTION_PROBLEM,
	errorsFromCause,
	failedAs,
	isMultiFactorAuthRequired,
	isUnusableLink,
	isUnverifiedEmail,
	passwordReauthRefusal,
	RefusalError,
	refusalError,
	refusalErrors,
	refusalMessage,
	refusalOrConfirmable,
	SERVICE_PROBLEM,
	totpCodeRefusal
} from './formErrors.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { jsonResponse } from './testResponse.js';

const FIELDS = { emailId: 'email', passwordId: 'password' };

/*
 * `formErrors.usage.spec.ts` cannot read this module: it holds Identity
 * Platform's own error codes, and `auth/invalid-credential` is an
 * identifier we do not own. So the wording rules are asserted here
 * instead, over every message the module can actually return -- which is
 * stricter than a grep, because it checks the strings a reader sees
 * rather than the strings the file contains.
 */
const BANNED = /\b(please|valid|invalid|required)\b/i;

const EVERY_CODE = [
	'auth/invalid-credential',
	'auth/invalid-login-credentials',
	'auth/wrong-password',
	'auth/user-not-found',
	'auth/invalid-email',
	'auth/email-already-in-use',
	'auth/weak-password',
	'auth/user-disabled',
	'auth/too-many-requests',
	'auth/network-request-failed',
	'auth/something-we-have-never-seen'
];

describe('authRefusal', () => {
	it('says the same thing for every way a sign-in can be wrong', async () => {
		// One message for all four, on purpose: naming which half was wrong
		// tells anyone who asks whether an address has an account here.
		const messages = [
			'auth/invalid-credential',
			'auth/invalid-login-credentials',
			'auth/wrong-password',
			'auth/user-not-found'
		].map((code) => authRefusal({ code }, FIELDS));

		for (const refusal of messages) {
			expect(refusal.message).toBe("The email address or password isn't correct");
			expect(refusal.targetId).toBe('email');
		}
	});

	it('sends a malformed address to the email field', () => {
		const refusal = authRefusal({ code: 'auth/invalid-email' }, FIELDS);

		expect(refusal.message).toBe(
			'Enter an email address in the correct format, like name@example.com'
		);
		expect(refusal.targetId).toBe('email');
	});

	it('sends an address that already has an account to the email field', () => {
		const refusal = authRefusal({ code: 'auth/email-already-in-use' }, FIELDS);

		expect(refusal.message).toContain('already has an account');
		expect(refusal.targetId).toBe('email');
	});

	// Identity Platform's password policy answers with the first code; the
	// default six-character rule answered with the second (#1538).
	it.each(['auth/password-does-not-meet-requirements', 'auth/weak-password'])(
		'sends a refused password (%s) to the password field, in the browser check words',
		(code) => {
			const refusal = authRefusal({ code }, FIELDS);

			expect(refusal.message).toBe('Password must be 15 characters or more');
			expect(refusal.targetId).toBe('password');
		}
	);

	/*
	 * Rate limiting, a disabled account and a dead connection are all true
	 * of the attempt rather than of an answer on the form, so none of them
	 * points at a control: sending a reader to a field she filled in
	 * correctly is a lie about what is wrong.
	 */
	it.each(['auth/user-disabled', 'auth/too-many-requests', 'auth/network-request-failed'])(
		'names no field for %s',
		(code) => {
			expect(authRefusal({ code }, FIELDS).targetId).toBeUndefined();
		}
	);

	it('falls back to the service message for a code we have never seen', () => {
		expect(authRefusal({ code: 'auth/brand-new' }, FIELDS).message).toBe(SERVICE_PROBLEM);
	});

	// A thrown string, a null, an Error with no code: all of them arrive
	// here, and none of them may crash the handler that is reporting a
	// failure.
	it.each([[undefined], ['a string'], [new Error('boom')], [{ code: 42 }]])(
		'falls back to the service message for %s',
		(cause) => {
			expect(authRefusal(cause, FIELDS).message).toBe(SERVICE_PROBLEM);
		}
	);

	it('never writes a banned word, whatever the code', () => {
		const offenses = EVERY_CODE.map((code) => authRefusal({ code }, FIELDS).message).filter(
			(message) => BANNED.test(message)
		);

		expect(offenses).toEqual([]);
	});

	it('never writes a banned word in the service message', () => {
		expect(BANNED.test(SERVICE_PROBLEM)).toBe(false);
	});
});

describe('passwordReauthRefusal', () => {
	const passwordId = 'password';

	it.each(['auth/invalid-credential', 'auth/wrong-password'])(
		'sends %s to the password field',
		(code) => {
			const refusal = passwordReauthRefusal({ code }, passwordId);

			expect(refusal.message).toBe("Password isn't correct");
			expect(refusal.targetId).toBe(passwordId);
		}
	);

	// Rate limiting and a dead connection are both true of the attempt
	// rather than of the password itself, so neither points at the field.
	it.each(['auth/too-many-requests', 'auth/network-request-failed'])(
		'names no field for %s',
		(code) => {
			expect(passwordReauthRefusal({ code }, passwordId).targetId).toBeUndefined();
		}
	);

	// #1504: the refusal Identity Platform gives an unverified address
	// names the cause and the next step, and points at no field.
	it('tells her to verify her email address for auth/unverified-email', () => {
		const refusal = passwordReauthRefusal({ code: 'auth/unverified-email' }, passwordId);

		expect(refusal.message).toContain("email address isn't verified");
		expect(refusal.message).toContain('follow its link');
		expect(refusal.targetId).toBeUndefined();
	});

	it('falls back to the service message for a code it has never seen', () => {
		expect(passwordReauthRefusal({ code: 'auth/brand-new' }, passwordId).message).toBe(
			SERVICE_PROBLEM
		);
	});

	it('never writes a banned word, whatever the code', () => {
		const offenses = [...EVERY_CODE, 'auth/brand-new']
			.map((code) => passwordReauthRefusal({ code }, passwordId).message)
			.filter((message) => BANNED.test(message));

		expect(offenses).toEqual([]);
	});
});

describe('totpCodeRefusal', () => {
	const codeId = 'code';

	it('sends a wrong or expired code to the code field', () => {
		const refusal = totpCodeRefusal({ code: 'auth/invalid-verification-code' }, codeId);

		expect(refusal.message).toBe(
			"The code isn't correct. Enter the 6-digit code from your authenticator app."
		);
		expect(refusal.targetId).toBe(codeId);
	});

	it.each(['auth/too-many-requests', 'auth/network-request-failed'])(
		'names no field for %s',
		(code) => {
			expect(totpCodeRefusal({ code }, codeId).targetId).toBeUndefined();
		}
	);

	it('falls back to the service message for a code it has never seen', () => {
		expect(totpCodeRefusal({ code: 'auth/brand-new' }, codeId).message).toBe(SERVICE_PROBLEM);
	});

	it('never writes a banned word, whatever the code', () => {
		const offenses = [...EVERY_CODE, 'auth/brand-new']
			.map((code) => totpCodeRefusal({ code }, codeId).message)
			.filter((message) => BANNED.test(message));

		expect(offenses).toEqual([]);
	});
});

describe('isMultiFactorAuthRequired', () => {
	it('recognizes Identity Platform’s own code for a second-factor challenge', () => {
		expect(isMultiFactorAuthRequired({ code: 'auth/multi-factor-auth-required' })).toBe(true);
	});

	it.each([[undefined], ['a string'], [new Error('boom')], [{ code: 'auth/wrong-password' }]])(
		'reads %s as anything else',
		(cause) => {
			expect(isMultiFactorAuthRequired(cause)).toBe(false);
		}
	);
});

describe('isUnverifiedEmail', () => {
	it('recognizes Identity Platform’s own code for an unverified address', () => {
		expect(isUnverifiedEmail({ code: 'auth/unverified-email' })).toBe(true);
	});

	it.each([[undefined], ['a string'], [{ code: 'auth/wrong-password' }]])('reads %s as anything else', (cause) => {
		expect(isUnverifiedEmail(cause)).toBe(false);
	});
});

describe('isUnusableLink', () => {
	it.each([[400], [404], [410]])('reads a %i carrying the link code as a link that cannot be used', async (status) => {
		const response = jsonResponse({ code: 'LINK_UNUSABLE', message: 'this link is gone' }, status);
		expect(await isUnusableLink(response)).toBe(true);
	});

	it('leaves the body readable for the caller', async () => {
		const response = Response.json({ code: 'LINK_UNUSABLE', message: 'this link is gone' }, { status: 400 });
		await isUnusableLink(response);
		expect(await refusalMessage(response)).toBe('this link is gone');
	});

	// The same status carries a refusal the person can fix, and a 409 is a
	// question the screen answers (#610's sign-out warning): neither says
	// the link is spent, whatever the words are.
	it.each([
		[400, { code: 'INVALID_ARGUMENT', message: 'this link is invalid or has expired' }],
		[404, { code: 'NOT_FOUND', message: 'not found' }],
		[409, { code: 'SESSION_EVICTION_UNCONFIRMED', message: 'sign out?' }]
	])('reads a %i with another code as not the link', async (status, body) => {
		expect(await isUnusableLink(jsonResponse(body, status))).toBe(false);
	});

	it.each([[500], [200]])('reads a %i as not the link', async (status) => {
		expect(await isUnusableLink(jsonResponse({ code: 'LINK_UNUSABLE', message: 'x' }, status))).toBe(false);
	});

	it('reads a body that is not JSON as not the link', async () => {
		expect(await isUnusableLink(new Response('plain text', { status: 400 }))).toBe(false);
	});
});

describe('refusalMessage', () => {
	/*
	 * A 4xx is the server saying something true about this submission, and
	 * it is the only thing that knows -- so its own words are shown. The
	 * BFF writes them two ways today (see api.ts), and this reads either.
	 */
	it('shows the server’s words for a refusal it alone knows the reason for', async () => {
		expect(await refusalMessage(jsonResponse('That address is already invited', 409))).toBe(
			'That address is already invited'
		);
	});

	it('reads the message out of a structured error body', async () => {
		expect(
			await refusalMessage(jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The token has expired' }, 400))
		).toBe('The token has expired');
	});

	// A 5xx is ours. Whatever it says about itself, it says nothing the
	// reader can act on.
	it('owns a server fault rather than repeating it', async () => {
		expect(await refusalMessage(jsonResponse('sql: no rows in result set', 500))).toBe(
			SERVICE_PROBLEM
		);
	});

	it('owns an empty refusal, which tells the reader nothing at all', async () => {
		expect(await refusalMessage(jsonResponse('', 403))).toBe(SERVICE_PROBLEM);
	});

	it.each(['null', '42', '"text"'])('falls back to the raw text when the JSON body %s is not an object', async (body) => {
		expect(await refusalMessage(jsonResponse(body, 400))).toBe(body);
	});

	it('falls back to the raw text when the body is neither JSON nor empty', async () => {
		expect(await refusalMessage(jsonResponse("This Engagement can't be found", 404))).toBe(
			"This Engagement can't be found"
		);
	});

	it('falls back to the raw text when the JSON carries no message', async () => {
		expect(await refusalMessage(jsonResponse({ code: 'INVALID_ARGUMENT' }, 400))).toBe(
			'{"code":"INVALID_ARGUMENT"}'
		);
	});
});

/*
 * `apiErrorMessage` (apiErrorMessage.ts) is `parseRefusal` projected to
 * one string, the same as `refusalMessage` above -- except it calls
 * `parseRefusal(response, { opaque5xx: false })`, so the sentence written for a 502
 * still comes through rather than collapsing to `SERVICE_PROBLEM`. That
 * keeps its fifty-six call sites' existing behavior unchanged across
 * #840 -- `parseRefusal` is still the one reader of the envelope, this
 * is just the other value its own "5xx split" parameter was built to
 * let a caller opt out of, which `clearEmailSuppression`'s doc comment
 * explains a real caller needs.
 */
describe('apiErrorMessage', () => {
	it('reads the message out of a structured error body', async () => {
		expect(
			await apiErrorMessage(jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The token has expired' }, 400))
		).toBe('The token has expired');
	});

	it('falls back to the raw text when the body is neither JSON nor empty', async () => {
		expect(await apiErrorMessage(jsonResponse("This Engagement can't be found", 404))).toBe(
			"This Engagement can't be found"
		);
	});

	it('falls back to the raw text when the JSON carries no message', async () => {
		expect(await apiErrorMessage(jsonResponse({ code: 'CONFLICT' }, 409))).toBe(
			'{"code":"CONFLICT"}'
		);
	});

	// Unlike `refusalMessage`, a sentence written for a 502 or a 503 still comes through --
	// `clearEmailSuppression`'s doc comment is why: a failed Mailgun call's
	// 502 carries a clause ("nothing was changed") worth keeping.
	it('shows a 502’s own sentence rather than collapsing it to SERVICE_PROBLEM', async () => {
		expect(
			await apiErrorMessage(
				jsonResponse({ message: "We couldn't reach the email service. Nothing was changed." }, 502)
			)
		).toBe("We couldn't reach the email service. Nothing was changed.");
	});

	it.each([
		['the BFF’s own 500', jsonResponse({ code: 'INTERNAL_ERROR', message: 'internal error' }, 500)],
		['a 500 in plain text', jsonResponse('boom', 500)],
		['a proxy’s page', jsonResponse('<html>Bad gateway</html>', 502)],
		['an empty 503', jsonResponse('', 503)]
	])('never shows the text of %s (#1935)', async (_, response) => {
		const refused = await refusalError(response.clone());

		expect(await apiErrorMessage(response)).toBe(SERVICE_PROBLEM);
		expect(errorsFromCause(refused)).toEqual([{ message: SERVICE_PROBLEM }]);
	});

	it.each([
		['1200', 'Too many tries in a short time. Try again in 20 minutes.'],
		['43', 'Too many tries in a short time. Try again in 1 minute.'],
		[undefined, 'Too many tries in a short time. Try again later.']
	])('says how long a rate limit lasts, from a Retry-After of %s (#1935)', async (retryAfter, words) => {
		const limited = () =>
			jsonResponse(
				{ code: 'RATE_LIMITED', message: 'too many requests -- try again in 43 seconds' },
				429,
				retryAfter === undefined ? {} : { 'Retry-After': retryAfter }
			);

		expect(await apiErrorMessage(limited())).toBe(words);
		expect(await refusalErrors(limited())).toEqual([{ message: words }]);
	});

	it('falls back to the raw text on an empty body, rather than SERVICE_PROBLEM', async () => {
		expect(await apiErrorMessage(jsonResponse('', 403))).toBe('');
	});
});

/*
 * #488's half of #467's own gap: `details` is a field-keyed map
 * (docs/api-design.md section 7), so a refusal that names fields maps
 * each one onto the route's own control id -- an unmapped key still
 * reports its message, just with no link to send the reader to.
 */
describe('refusalError', () => {
	it('keeps the status of the refused response, so a caller can tell a malformed request from a failed one', async () => {
		const refused = await refusalError(jsonResponse({ error: 'doula must be a staff id' }, 400));

		expect(refused).toBeInstanceOf(RefusalError);
		expect(refused.status).toBe(400);
		expect(new RefusalError('no status').status).toBeUndefined();
	});
});

describe('refusalErrors', () => {
	const FIELD_IDS = { inviteToken: 'invite-token-field' };

	it('reads one FormError per details entry, targeted at the route’s control', async () => {
		const errors = await refusalErrors(
			jsonResponse(
				{ code: 'INVALID_ARGUMENT', message: "We couldn't read this request", details: { inviteToken: 'Enter the invitation link you were sent' } },
				400
			),
			FIELD_IDS
		);

		expect(errors).toEqual([
			{ message: 'Enter the invitation link you were sent', targetId: 'invite-token-field' }
		]);
	});

	it('leaves a details key with no matching control untargeted rather than dropping it', async () => {
		const errors = await refusalErrors(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'refused', details: { someUnmappedField: 'Enter a value' } }, 400),
			FIELD_IDS
		);

		expect(errors).toEqual([{ message: 'Enter a value', targetId: undefined }]);
	});

	it('falls back to one untargeted entry when there is no details', async () => {
		const errors = await refusalErrors(jsonResponse('That address is already invited', 409));

		expect(errors).toEqual([{ message: 'That address is already invited' }]);
	});

	it('falls back to one untargeted entry when details is empty', async () => {
		const errors = await refusalErrors(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'refused', details: {} }, 400)
		);

		expect(errors).toEqual([{ message: 'refused' }]);
	});

	it('reports the service problem as one untargeted entry for a 5xx', async () => {
		const errors = await refusalErrors(jsonResponse('sql: no rows in result set', 500));

		expect(errors).toEqual([{ message: SERVICE_PROBLEM }]);
	});

	it('reports the service problem as one untargeted entry for an empty body', async () => {
		const errors = await refusalErrors(jsonResponse('', 403));

		expect(errors).toEqual([{ message: SERVICE_PROBLEM }]);
	});

	it('defaults fieldIds to empty when the caller has no fields to target', async () => {
		const errors = await refusalErrors(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'refused', details: { email: 'Enter an email address' } }, 400)
		);

		expect(errors).toEqual([{ message: 'Enter an email address', targetId: undefined }]);
	});
});

describe('refusalOrConfirmable', () => {
	/*
	 * #610's cross-population refusal, told apart by its code rather than
	 * by its prose: the page renders this as a warning above a
	 * press-through button, never in the error summary.
	 */
	it('reads a 409 SESSION_EVICTION_UNCONFIRMED as something to press through', async () => {
		const refusal = await refusalOrConfirmable(
			jsonResponse(
				{
					code: 'SESSION_EVICTION_UNCONFIRMED',
					message: 'Continuing signs you out of your Practice in this browser.'
				},
				409
			)
		);

		expect(refusal).toEqual({
			kind: 'confirmable',
			message: 'Continuing signs you out of your Practice in this browser.'
		});
	});

	it('reads a 409 carrying any other code as an error', async () => {
		const refusal = await refusalOrConfirmable(
			jsonResponse({ code: 'CONFLICT', message: 'That address is already invited' }, 409)
		);

		expect(refusal).toEqual({
			kind: 'errors',
			errors: [{ message: 'That address is already invited' }],
			code: 'CONFLICT'
		});
	});

	it('reads the eviction code on any other status as an error', async () => {
		const refusal = await refusalOrConfirmable(
			jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED', message: 'Add a website first' }, 400)
		);

		expect(refusal).toEqual({
			kind: 'errors',
			errors: [{ message: 'Add a website first' }],
			code: 'SESSION_EVICTION_UNCONFIRMED'
		});
	});

	/*
	 * The reason the eviction refusal got its own code rather than reusing
	 * FAILED_PRECONDITION: three unrelated 409s already carry that one
	 * (payments/connect, client/erase), and every one of them has to stay
	 * an error rather than a button she can press through.
	 */
	it('reads a 409 FAILED_PRECONDITION as an error, not a press-through', async () => {
		const refusal = await refusalOrConfirmable(
			jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Settle the open invoice first' }, 409)
		);

		expect(refusal).toEqual({
			kind: 'errors',
			errors: [{ message: 'Settle the open invoice first' }],
			code: 'FAILED_PRECONDITION'
		});
	});

	it('reads a 409 with no message at all as an error, never as an empty warning', async () => {
		const refusal = await refusalOrConfirmable(jsonResponse({ code: 'SESSION_EVICTION_UNCONFIRMED' }, 409));

		expect(refusal).toEqual({
			kind: 'errors',
			errors: [{ message: '{"code":"SESSION_EVICTION_UNCONFIRMED"}' }],
			code: 'SESSION_EVICTION_UNCONFIRMED'
		});
	});

	it('maps details onto the route’s controls, same as refusalErrors', async () => {
		const refusal = await refusalOrConfirmable(
			jsonResponse(
				{ code: 'INVALID_ARGUMENT', message: 'refused', details: { token: 'Enter the code' } },
				400
			),
			{ token: 'token-field' }
		);

		expect(refusal).toEqual({
			kind: 'errors',
			errors: [{ message: 'Enter the code', targetId: 'token-field' }],
			code: 'INVALID_ARGUMENT'
		});
	});

	it('reports the service problem for a 5xx', async () => {
		const refusal = await refusalOrConfirmable(jsonResponse('boom', 500));

		expect(refusal).toEqual({ kind: 'errors', errors: [{ message: SERVICE_PROBLEM }] });
	});
});

describe('refusalError and errorsFromCause', () => {
	it('carries the BFF details through a throw and targets each one', async () => {
		const cause = await refusalError(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'givenName is required',
					details: { givenName: "Enter the Client's first name" }
				},
				400
			)
		);

		expect(cause).toBeInstanceOf(RefusalError);
		expect(cause.message).toBe('givenName is required');
		expect(errorsFromCause(cause, { givenName: 'given-name-field' })).toEqual([
			{ message: "Enter the Client's first name", targetId: 'given-name-field' }
		]);
	});

	it('leaves a details key the route does not map untargeted', async () => {
		const cause = await refusalError(
			jsonResponse(
				{ code: 'INVALID_ARGUMENT', message: 'refused', details: { note: 'Shorten the note' } },
				400
			)
		);

		expect(errorsFromCause(cause, { givenName: 'given-name-field' })).toEqual([
			{ message: 'Shorten the note', targetId: undefined }
		]);
	});

	it('degrades to the one untargeted message when the BFF names no field', async () => {
		const cause = await refusalError(
			jsonResponse({ code: 'CONFLICT', message: 'already merged' }, 409)
		);

		expect(errorsFromCause(cause, { givenName: 'given-name-field' })).toEqual([
			{ message: 'already merged' }
		]);
	});

	it('degrades to the one untargeted message when the details are empty', async () => {
		const cause = await refusalError(
			jsonResponse({ code: 'CONFLICT', message: 'already merged', details: {} }, 409)
		);

		expect(errorsFromCause(cause)).toEqual([{ message: 'already merged' }]);
	});

	it("shows a 5xx's own message, matching what apiErrorMessage did at these call sites", async () => {
		const cause = await refusalError(
			jsonResponse({ code: 'INTERNAL_ERROR', message: 'mailgun refused' }, 502)
		);

		expect(errorsFromCause(cause)).toEqual([{ message: 'mailgun refused' }]);
	});

	it('reads an ordinary Error as its own message', () => {
		expect(errorsFromCause(new Error('Failed to fetch'))).toEqual([
			{ message: 'Failed to fetch' }
		]);
	});

	it('reads something thrown that is not an Error as the service problem', () => {
		expect(errorsFromCause('a bare string')).toEqual([{ message: SERVICE_PROBLEM }]);
	});
});

describe('a request that never reached the service (#1935)', () => {
	it.each([
		['fetch’s own failure', new TypeError('Failed to fetch')],
		['Identity Platform’s', { code: 'auth/network-request-failed' }]
	])('says so for %s, on a form, a list and a screen that words its own failures', (_, cause) => {
		expect(errorsFromCause(cause)).toEqual([{ message: CONNECTION_PROBLEM }]);
		expect(connectionOr(cause, "We couldn't save it. Try again.")).toBe(CONNECTION_PROBLEM);
		expect(failedAs(cause, "We couldn't load more.")).toBeInstanceOf(TypeError);
		expect(failedAs(cause, "We couldn't load more.").message).toBe(CONNECTION_PROBLEM);
		expect(authRefusal(cause, FIELDS)).toEqual({ message: CONNECTION_PROBLEM });
	});

	it('keeps the screen’s own words for every other failure', () => {
		const cause = new RefusalError('internal error', undefined, 500);

		expect(connectionOr(cause, "We couldn't save it. Try again.")).toBe("We couldn't save it. Try again.");
		expect(failedAs(cause, "We couldn't load more.")).toEqual(new Error("We couldn't load more."));
	});
});

describe('emailFormatError', () => {
	it('passes an address with something on each side of the @', () => {
		expect(emailFormatError('name@example.com')).toBeUndefined();
	});

	it('refuses an address with nothing before the @', () => {
		expect(emailFormatError('@example.com')).toBe(
			'Enter an email address in the correct format, like name@example.com'
		);
	});

	it('refuses an address with nothing after the @', () => {
		expect(emailFormatError('name@')).toBe(
			'Enter an email address in the correct format, like name@example.com'
		);
	});

	it('refuses an address with no @ at all', () => {
		expect(emailFormatError('nameexample.com')).toBe(
			'Enter an email address in the correct format, like name@example.com'
		);
		expect(BANNED.test(emailFormatError('nameexample.com')!)).toBe(false);
	});
});
