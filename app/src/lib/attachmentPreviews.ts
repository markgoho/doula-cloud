interface PicturedMessage {
	messageId: string;
	attachmentContentType?: string;
}

export interface Previews {
	/**
	Object URLs by message id, `''` for a picture that did not load.
	*/
	urls: Record<string, string>;
	/**
	Why a picture's read never reached the service, where one did not.
	*/
	unreached?: Error;
}

/**
 * Object URLs for the image attachments in `messages` that `alreadyLoaded`
 * holds none for. `read` fetches one attachment, since the endpoint needs the
 * session cookie a plain `<img src>` cannot send.
 *
 * A picture that does not load is `''`, not a throw: the thread stays whole,
 * the picture's reserved box goes, and the next read asks for it once more.
 * The caller owns revoking the URLs.
 */
export async function previewURLs(
	read: (messageId: string) => Promise<Response>,
	messages: readonly PicturedMessage[],
	alreadyLoaded: Readonly<Record<string, string>>
): Promise<Previews> {
	const previews: Previews = { urls: {} };
	const held = new Map(Object.entries(alreadyLoaded));
	await Promise.all(
		messages
			.filter((message) => message.attachmentContentType?.startsWith('image/') && !held.get(message.messageId))
			.map(async ({ messageId }) => {
				previews.urls[messageId] = '';
				try {
					const response = await read(messageId);
					if (response.ok) previews.urls[messageId] = URL.createObjectURL(await response.blob());
				} catch (error) {
					previews.unreached = error as Error;
				}
			})
	);
	return previews;
}
