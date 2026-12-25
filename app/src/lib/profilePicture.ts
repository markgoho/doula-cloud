/*
 * A Staff member's own picture (#3671): cut square in the browser, sent to
 * the BFF, which decides what it accepts (api/internal/profileimage) and
 * says so in its own words.
 */
import { readRoute, routeRequest } from './bffRoute.js';
import { failedAs, refusalMessage, SERVICE_PROBLEM } from './formErrors.js';

/**
 * What the file chooser offers. A phone's Photos library hands over a HEIC
 * photo as a JPEG when it is asked for only these two.
 */
export const PICTURE_ACCEPT = 'image/jpeg,image/png';

const SIDE = 512;
const QUALITY = 0.9;

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * The picture cut to a centered square no larger than the one the BFF keeps,
 * with the photo's orientation applied. A file the browser cannot read, a
 * HEIC photo outside Safari for one, is sent as it is, so the BFF says what
 * is wrong with it.
 */
export async function squareForUpload(file: File): Promise<Blob> {
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		return file;
	}
	const side = Math.min(bitmap.width, bitmap.height);
	const size = Math.min(side, SIDE);
	const canvas = new OffscreenCanvas(size, size);
	const context = canvas.getContext('2d');
	/* istanbul ignore next -- a 2D context is always given for a canvas nothing else has drawn on */
	if (context === null) {
		bitmap.close();
		return file;
	}
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, size, size);
	context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
	bitmap.close();
	return canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY });
}

/**
 * Stores the picture as the signed-in person's own and returns its version.
 * Throws an Error whose message is for the person to read.
 */
export async function savePicture(fetcher: Fetcher, file: File): Promise<string> {
	const form = new FormData();
	form.set('picture', await squareForUpload(file), 'picture.jpg');
	let response: Response;
	try {
		response = await fetcher(...routeRequest('PUT /api/staff/picture', {}, { body: form }));
	} catch (error) {
		throw failedAs(error, SERVICE_PROBLEM);
	}
	if (!response.ok) throw new Error(await refusalMessage(response));
	const saved = await readRoute('PUT /api/staff/picture', response);
	return saved.pictureVersion;
}

/**
 * Removes the signed-in person's own picture. Throws an Error whose message
 * is for the person to read.
 */
export async function removePicture(fetcher: Fetcher): Promise<void> {
	let response: Response;
	try {
		response = await fetcher(...routeRequest('DELETE /api/staff/picture', {}));
	} catch (error) {
		throw failedAs(error, SERVICE_PROBLEM);
	}
	if (!response.ok) throw new Error(await refusalMessage(response));
}
