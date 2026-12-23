/**
Sends a request that is given up when no answer has begun within `ms`: the
signal aborts with `reason`, which is then what `send` rejects with. Once the
answer begins its body may take as long as it takes.
*/
export async function answerWithin(
	ms: number,
	reason: Error,
	send: (signal: AbortSignal) => Promise<Response>
): Promise<Response> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(reason), ms);
	try {
		return await send(controller.signal);
	} finally {
		clearTimeout(timer);
	}
}
