import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	canConnectStatusStillMove,
	connect,
	loadConnectStatus,
	nudgeOwnersToConnect,
	pollConnectStatus,
	recordConnectReturn,
	type ConnectStatusResult
} from './payments.js';
import { jsonResponse } from './testResponse.js';

describe('loadConnectStatus', () => {
	it('fetches the practice payments connect path and returns the decoded status', async () => {
		const status = {
			status: 'active',
			cardPaymentsStatus: 'active',
			payoutsStatus: 'active',
			requirementsDue: []
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(status));

		const result = await loadConnectStatus(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/connect');
		expect(result).toEqual(status);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('forbidden', 403));

		await expect(loadConnectStatus(fetcher, 'practice-1')).rejects.toThrow('forbidden');
	});
});

describe('connect', () => {
	it('posts to the practice payments connect path and returns the onboarding URL', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ onboardingUrl: 'https://connect.stripe.com/setup/1' }));

		const result = await connect(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/connect', { method: 'POST' });
		expect(result).toBe('https://connect.stripe.com/setup/1');
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('forbidden: owner only', 403));

		await expect(connect(fetcher, 'practice-1')).rejects.toThrow('forbidden: owner only');
	});

	it("reads #442's structured refusal as its sentence, not as its JSON", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'FAILED_PRECONDITION',
					message: 'Tell us where Clients can find you online before you connect Stripe.'
				},
				400
			)
		);

		await expect(connect(fetcher, 'practice-1')).rejects.toThrow(
			'Tell us where Clients can find you online before you connect Stripe.'
		);
	});
});

function statusResult(overrides: Partial<ConnectStatusResult> = {}): ConnectStatusResult {
	return {
		status: 'pending',
		cardPaymentsStatus: 'pending',
		payoutsStatus: 'pending',
		requirementsDue: [],
		...overrides
	};
}

describe('nudgeOwnersToConnect', () => {
	it('posts to the nudge path under the connect path', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response(undefined, { status: 202 }));

		await nudgeOwnersToConnect(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/connect/nudge', { method: 'POST' });
	});

	it('throws with the refusal the server sent', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('asked already this week', 409));

		await expect(nudgeOwnersToConnect(fetcher, 'practice-1')).rejects.toThrow('asked already this week');
	});
});

describe('recordConnectReturn', () => {
	it('posts to the return path under the connect path', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response(undefined, { status: 204 }));

		await recordConnectReturn(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/payments/connect/return', { method: 'POST' });
	});

	it('resolves when the server refuses', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('no account', 409));

		await expect(recordConnectReturn(fetcher, 'practice-1')).resolves.toBeUndefined();
	});

	it('resolves when the request never arrives', async () => {
		const fetcher = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

		await expect(recordConnectReturn(fetcher, 'practice-1')).resolves.toBeUndefined();
	});
});

describe('canConnectStatusStillMove', () => {
	it('is true for pending, which always reports nothing outstanding', () => {
		expect(canConnectStatusStillMove(statusResult({ status: 'pending' }))).toBe(true);
	});

	it('is true for a non-active status that reports nothing outstanding', () => {
		expect(canConnectStatusStillMove(statusResult({ status: 'payouts_restricted', requirementsDue: [] }))).toBe(
			true
		);
	});

	it('is true with requirements due, which on the return is Stripe catching up (#2565)', () => {
		expect(
			canConnectStatusStillMove(
				statusResult({ status: 'onboarding_incomplete', requirementsDue: ['configuration.merchant.mcc'] })
			)
		).toBe(true);
	});

	it('is false once active, even with an empty requirementsDue', () => {
		expect(canConnectStatusStillMove(statusResult({ status: 'active', requirementsDue: [] }))).toBe(false);
	});
});

// The server project has no document; this stands one in with just what the
// poll reads of it: `hidden` and the visibilitychange event.
function stubDocument() {
	const target = new EventTarget();
	const fake = {
		hidden: false,
		addEventListener: target.addEventListener.bind(target),
		removeEventListener: target.removeEventListener.bind(target)
	};
	vi.stubGlobal('document', fake);
	return {
		set(isHidden: boolean) {
			fake.hidden = isHidden;
		},
		change() {
			target.dispatchEvent(new Event('visibilitychange'));
		}
	};
}

describe('pollConnectStatus', () => {
	const practiceId = 'practice-1';

	afterEach(() => {
		vi.useRealTimers();
	});

	it('re-reads after the first delay, reports the result, and stops once the status is active', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'active' })));
		const onResult = vi.fn();
		const onError = vi.fn();
		const onStopped = vi.fn();

		pollConnectStatus(fetcher, practiceId, statusResult(), { onResult, onError, onStopped }, [10, 20]);
		await vi.advanceTimersByTimeAsync(10);

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(onResult).toHaveBeenCalledWith(statusResult({ status: 'active' }));
		expect(onStopped).toHaveBeenCalledTimes(1);
		expect(onError).not.toHaveBeenCalled();
	});

	it('re-reads on the default schedule when none is passed', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'active' })));
		const onResult = vi.fn();
		const onStopped = vi.fn();

		pollConnectStatus(fetcher, practiceId, statusResult(), { onResult, onError: vi.fn(), onStopped });
		await vi.advanceTimersByTimeAsync(60_000);

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(onResult).toHaveBeenCalledWith(statusResult({ status: 'active' }));
		expect(onStopped).toHaveBeenCalledTimes(1);
	});

	it('keeps re-reading on the schedule while the status keeps moving', async () => {
		vi.useFakeTimers();
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(jsonResponse(statusResult({ status: 'pending' })))
			.mockResolvedValueOnce(jsonResponse(statusResult({ status: 'active' })));
		const onResult = vi.fn();
		const onStopped = vi.fn();

		pollConnectStatus(fetcher, practiceId, statusResult(), { onResult, onError: vi.fn(), onStopped }, [10, 20]);

		await vi.advanceTimersByTimeAsync(10);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(onStopped).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(20);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(onResult).toHaveBeenLastCalledWith(statusResult({ status: 'active' }));
		expect(onStopped).toHaveBeenCalledTimes(1);
	});

	it('says when each re-read goes out, before its answer lands', async () => {
		vi.useFakeTimers();
		let resolveFetch!: (response: Response) => void;
		const fetcher = vi.fn(() => new Promise<Response>((resolve) => (resolveFetch = resolve)));
		const onRead = vi.fn();
		const onResult = vi.fn();

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onRead, onResult, onError: vi.fn(), onStopped: vi.fn() },
			[10, 20]
		);
		await vi.advanceTimersByTimeAsync(10);

		expect(onRead).toHaveBeenCalledTimes(1);
		expect(onResult).not.toHaveBeenCalled();

		resolveFetch(jsonResponse(statusResult({ status: 'pending' })));
		await vi.advanceTimersByTimeAsync(0);
		expect(onResult).toHaveBeenCalledTimes(1);
		handle.stop();
	});

	it('schedules nothing more, and does not report stopping, when the caller stops it from onResult', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'pending' })));
		const onStopped = vi.fn();
		const callbacks = {
			onResult: () => handle.stop(),
			onError: vi.fn(),
			onStopped
		};
		const handle = pollConnectStatus(fetcher, practiceId, statusResult(), callbacks, [10, 20]);

		await vi.advanceTimersByTimeAsync(1000);

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(onStopped).not.toHaveBeenCalled();
	});

	it('stops at the ceiling, never reading past the end of the delay schedule', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'pending' })));
		const onStopped = vi.fn();

		pollConnectStatus(fetcher, practiceId, statusResult(), { onResult: vi.fn(), onError: vi.fn(), onStopped }, [
			10,
			10
		]);

		await vi.advanceTimersByTimeAsync(20);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(onStopped).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1000);
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('stops and reports the failure on a rejected read, without scheduling another', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockRejectedValue(new Error('network down'));
		const onError = vi.fn();
		const onStopped = vi.fn();

		pollConnectStatus(fetcher, practiceId, statusResult(), { onResult: vi.fn(), onError, onStopped }, [10, 20]);
		await vi.advanceTimersByTimeAsync(10);

		expect(onError).toHaveBeenCalledTimes(1);
		expect(onStopped).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1000);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it('discards an in-flight read that resolves after stop() -- no callback, no further schedule', async () => {
		vi.useFakeTimers();
		let resolveFetch!: (response: Response) => void;
		const fetcher = vi.fn(() => new Promise<Response>((resolve) => (resolveFetch = resolve)));
		const onResult = vi.fn();
		const onError = vi.fn();
		const onStopped = vi.fn();

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onResult, onError, onStopped },
			[10, 20]
		);
		await vi.advanceTimersByTimeAsync(10);
		expect(fetcher).toHaveBeenCalledTimes(1);

		handle.stop();
		resolveFetch(jsonResponse(statusResult({ status: 'active' })));
		await vi.advanceTimersByTimeAsync(0);

		expect(onResult).not.toHaveBeenCalled();
		expect(onError).not.toHaveBeenCalled();
		expect(onStopped).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(20);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it('stop() cancels the next scheduled read, and is safe to call more than once', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'pending' })));
		const onStopped = vi.fn();

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onResult: vi.fn(), onError: vi.fn(), onStopped },
			[10, 20]
		);
		handle.stop();
		handle.stop();

		await vi.advanceTimersByTimeAsync(30);

		expect(fetcher).not.toHaveBeenCalled();
		expect(onStopped).not.toHaveBeenCalled();
	});

	it('reads nothing while the page is hidden, and carries on when it is shown again (#2565)', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'pending' })));
		const hidden = stubDocument();
		hidden.set(false);

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onResult: vi.fn(), onError: vi.fn(), onStopped: vi.fn() },
			[10, 20]
		);
		hidden.set(true);
		hidden.change();
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetcher).not.toHaveBeenCalled();

		hidden.set(false);
		hidden.change();
		await vi.advanceTimersByTimeAsync(10);
		expect(fetcher).toHaveBeenCalledTimes(1);

		handle.stop();
		vi.unstubAllGlobals();
	});

	it('ignores a visibility change while a read is in flight, and one that changes nothing', async () => {
		vi.useFakeTimers();
		let resolveFetch!: (response: Response) => void;
		const fetcher = vi.fn(() => new Promise<Response>((resolve) => (resolveFetch = resolve)));
		const hidden = stubDocument();

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onResult: vi.fn(), onError: vi.fn(), onStopped: vi.fn() },
			[10, 20]
		);
		hidden.change();
		await vi.advanceTimersByTimeAsync(10);
		expect(fetcher).toHaveBeenCalledTimes(1);

		hidden.set(true);
		hidden.change();
		hidden.set(false);
		hidden.change();
		resolveFetch(jsonResponse(statusResult({ status: 'pending' })));
		await vi.advanceTimersByTimeAsync(20);
		expect(fetcher).toHaveBeenCalledTimes(2);

		handle.stop();
		hidden.change();
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetcher).toHaveBeenCalledTimes(2);
		vi.unstubAllGlobals();
	});

	it('does not schedule the next read when a read lands while the page is hidden', async () => {
		vi.useFakeTimers();
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(statusResult({ status: 'pending' })));
		const hidden = stubDocument();
		hidden.set(false);

		const handle = pollConnectStatus(
			fetcher,
			practiceId,
			statusResult(),
			{ onResult: vi.fn(), onError: vi.fn(), onStopped: vi.fn() },
			[10, 20]
		);
		hidden.set(true);
		await vi.advanceTimersByTimeAsync(10);
		expect(fetcher).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetcher).toHaveBeenCalledTimes(1);

		hidden.set(false);
		hidden.change();
		await vi.advanceTimersByTimeAsync(20);
		expect(fetcher).toHaveBeenCalledTimes(2);

		handle.stop();
		vi.unstubAllGlobals();
	});
});
