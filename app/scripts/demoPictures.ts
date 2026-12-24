import { defined } from '../src/testing/defined';
/*
 * Pictures for a few of the demo Practice's Staff (#3671), drawn here and
 * belonging to no one: a color field with a plain head and shoulders in a
 * lighter tone. The rest of the Staff keep the icon, so a walk sees both.
 */
// eslint-disable-next-line no-restricted-imports -- a PNG's pixel data is a zlib stream, and Bun's deflateSync writes raw deflate with no zlib header or checksum
import { deflateSync } from 'node:zlib';
import type { APIRequestContext } from '@playwright/test';
import { bffUrl } from '../e2e/bffUrl';
import { retryPastRateLimit } from '../e2e/rateLimit';
import { readOk } from './seedThroughBff';

const SIZE = 256;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const CRC_POLYNOMIAL = 0xED_B8_83_20;
const ALL_BITS = 0xFF_FF_FF_FF;
const BYTE = 0xFF;

const CRC_TABLE = Array.from({ length: 256 }, (_unused, n) => {
	let c = n;
	for (let bit = 0; bit < 8; bit++) c = c & 1 ? CRC_POLYNOMIAL ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Buffer): number {
	let c = ALL_BITS;
	for (const byte of bytes) c = defined(CRC_TABLE[(c ^ byte) & BYTE]) ^ (c >>> 8);
	return (c ^ ALL_BITS) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
	const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
}

type Color = readonly [number, number, number];

const mix = (from: Color, to: Color, amount: number): Color => [
	Math.round(from[0] + (to[0] - from[0]) * amount),
	Math.round(from[1] + (to[1] - from[1]) * amount),
	Math.round(from[2] + (to[2] - from[2]) * amount)
];

function colorAt(x: number, y: number, [top, bottom, figure]: readonly [Color, Color, Color], center: number): Color {
	const isHead = (x - center) ** 2 + (y - SIZE * 0.4) ** 2 < (SIZE * 0.17) ** 2;
	const isShoulders = (x - center) ** 2 / (SIZE * 0.36) ** 2 + (y - SIZE * 1.02) ** 2 / (SIZE * 0.4) ** 2 < 1;
	return isHead || isShoulders ? figure : mix(top, bottom, (x + y) / (SIZE * 2));
}

/**
 * A square PNG: a diagonal wash from `top` to `bottom`, with a head and
 * shoulders in `figure`, a little left or right of center by `lean`.
 */
export function drawnPicture(top: Color, bottom: Color, figure: Color, lean = 0): Buffer {
	const rows: Buffer[] = [];
	for (let y = 0; y < SIZE; y++) {
		const row = Buffer.alloc(1 + SIZE * 3);
		for (let x = 0; x < SIZE; x++) {
			const color = colorAt(x, y, [top, bottom, figure], SIZE / 2 + lean);
			row.set(color, 1 + x * 3);
		}
		rows.push(row);
	}
	const pixels = Buffer.concat(rows);
	const header = Buffer.alloc(13);
	header.writeUInt32BE(SIZE, 0);
	header.writeUInt32BE(SIZE, 4);
	header.set([8, 2, 0, 0, 0], 8);
	return Buffer.concat([
		PNG_SIGNATURE,
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(pixels)),
		chunk('IEND', Buffer.alloc(0))
	]);
}

const PICTURES: Record<string, Buffer> = {
	priya: drawnPicture([232, 150, 120], [180, 80, 110], [250, 232, 220]),
	lena: drawnPicture([120, 180, 170], [40, 100, 120], [226, 242, 238], 14),
	joss: drawnPicture([170, 150, 220], [90, 70, 160], [238, 232, 250], -12)
};

const OWNER_PICTURE = drawnPicture([240, 200, 110], [190, 120, 60], [252, 242, 220]);

type Headers = Record<string, string>;

async function putPicture(request: APIRequestContext, who: string, headers: Headers, buffer: Buffer): Promise<void> {
	const response = await retryPastRateLimit(() =>
		request.fetch(bffUrl('PUT /api/staff/picture', {}), {
			method: 'PUT',
			headers,
			multipart: { picture: { name: `${who}.png`, mimeType: 'image/png', buffer } }
		})
	);
	await readOk(response, `${who}'s picture`);
}

/**
 * Gives Renata, Priya, Lena and Joss a picture, through the BFF as each of
 * them, the way a person would.
 */
export async function seedStaffPictures(
	request: APIRequestContext,
	owner: Headers,
	staff: Partial<Record<string, { headers: Headers }>>
): Promise<void> {
	await putPicture(request, 'Renata', owner, OWNER_PICTURE);
	for (const [slug, buffer] of Object.entries(PICTURES)) {
		const member = staff[slug];
		if (member !== undefined) await putPicture(request, slug, member.headers, buffer);
	}
}
