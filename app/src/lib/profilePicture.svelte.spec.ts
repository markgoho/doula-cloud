import { describe, expect, it, vi } from 'vitest';
import { removePicture, savePicture, squareForUpload } from './profilePicture.js';

async function wideFile(): Promise<File> {
	const canvas = new OffscreenCanvas(40, 20);
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#c85078';
	context.fillRect(0, 0, 40, 20);
	return new File([await canvas.convertToBlob({ type: 'image/png' })], 'wide.png', { type: 'image/png' });
}

async function sizeOf(blob: Blob): Promise<[number, number]> {
	const bitmap = await createImageBitmap(blob);
	const size: [number, number] = [bitmap.width, bitmap.height];
	bitmap.close();
	return size;
}

const refusal = (status: number, message: string) =>
	Response.json({ code: 'VALIDATION_FAILED', message, details: { picture: message } }, { status });

describe('squareForUpload', () => {
	it('cuts the middle square out of a wide picture and sends it as a JPEG', async () => {
		const blob = await squareForUpload(await wideFile());

		expect(blob.type).toBe('image/jpeg');
		expect(await sizeOf(blob)).toEqual([20, 20]);
	});

	it('sends a file the browser cannot read as it is, so the service says what is wrong', async () => {
		const notAPicture = new File(['%PDF-1.7'], 'plan.heic', { type: 'image/heic' });

		expect(await squareForUpload(notAPicture)).toBe(notAPicture);
	});
});

describe('savePicture', () => {
	it('sends the picture as the form field the service reads and returns the new version', async () => {
		const fetcher = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async () => Response.json({ pictureVersion: 'v9' }));

		const version = await savePicture(fetcher, await wideFile());

		expect(version).toBe('v9');
		expect(fetcher).toHaveBeenCalledWith('/api/staff/picture', expect.objectContaining({ method: 'PUT' }));
		const body = fetcher.mock.calls[0]?.[1]?.body;
		expect(body).toBeInstanceOf(FormData);
		expect((body as FormData).get('picture')).toBeInstanceOf(Blob);
	});

	it('says what the service said when it refuses the picture', async () => {
		const fetcher = vi.fn(async () => refusal(422, 'The selected file is a HEIC photo. Choose a JPG or PNG instead'));

		await expect(savePicture(fetcher, await wideFile())).rejects.toThrow('The selected file is a HEIC photo. Choose a JPG or PNG instead');
	});

	it('says the connection was lost when the request never arrives', async () => {
		const fetcher = vi.fn(async () => {
			throw new TypeError('offline');
		});

		await expect(savePicture(fetcher, await wideFile())).rejects.toThrow("We couldn't reach the service. Check your connection and try again.");
	});
});

describe('removePicture', () => {
	it('asks the service to remove it', async () => {
		const fetcher = vi.fn(async () => new Response(undefined, { status: 204 }));

		await removePicture(fetcher);

		expect(fetcher).toHaveBeenCalledWith('/api/staff/picture', { method: 'DELETE' });
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn(async () => refusal(500, 'Something broke'));

		await expect(removePicture(fetcher)).rejects.toThrow('There is a problem with the service');
	});

	it('says the connection was lost when the request never arrives', async () => {
		const fetcher = vi.fn(async () => {
			throw new TypeError('offline');
		});

		await expect(removePicture(fetcher)).rejects.toThrow("We couldn't reach the service. Check your connection and try again.");
	});
});
