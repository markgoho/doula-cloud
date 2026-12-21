/*
 * Whose picture there is, and where it is read from (#3671). `Avatar` asks
 * this for the person it draws, so a screen that draws a Doula's circle names
 * who she is and nothing else: no request of its own and no picture to carry.
 *
 * The Practice session says, once per Practice, which Members have a picture
 * and at what version; a Client's Visits say it for the Doulas they name. A
 * picture's address carries its version, so a changed picture is a new
 * address that is read once, and an old one is kept by the device for good.
 *
 * Held in memory for the life of the tab and forgotten at sign-out.
 */
import { SvelteMap, SvelteURLSearchParams } from 'svelte/reactivity';
import { routePath } from './bffRoute.js';

const addresses = new SvelteMap<string, string>();

/**
 * The address of the picture of the person this key names, or nothing when
 * there is none.
 */
export function pictureAddress(key: string): string | undefined {
	return addresses.get(key);
}

/**
 * Keeps one picture's address under the key a circle asks by.
 */
export function rememberPictureAddress(key: string, address: string): void {
	addresses.set(key, address);
}

/**
 * Replaces what is known about a Practice's Members with what its session
 * says: each Member's picture at its version, and none for the rest.
 */
export function rememberPracticePictures(
	practiceId: string,
	pictures: readonly { staffId: string; version: string }[] | undefined
): void {
	addresses.clear();
	const listed = pictures ?? [];
	for (const { staffId, version } of listed) {
		addresses.set(staffId, routePath('GET /api/practices/{practiceId}/staff/{staffId}/picture', { practiceId, staffId }, new SvelteURLSearchParams({ v: version })));
	}
}

/**
 * Keeps the signed-in person's own picture, read from the route that belongs
 * to no Practice. A version of nothing forgets it.
 */
export function rememberOwnPicture(staffId: string, version: string | undefined): void {
	if (version) addresses.set(staffId, routePath('GET /api/staff/picture', {}, new SvelteURLSearchParams({ v: version })));
	else addresses.delete(staffId);
}

/**
 * Keeps the pictures of the Doulas a Client's Visits name. The key is the
 * picture's version: a Client is never told a Doula's staff id.
 */
export function rememberPortalPictures(engagementId: string, versions: Iterable<string | undefined>): void {
	for (const version of versions) {
		if (version) {
			addresses.set(
				version,
				routePath('GET /api/portal/engagements/{engagementId}/doula-pictures/{version}', { engagementId, version }, new SvelteURLSearchParams({ v: version }))
			);
		}
	}
}

/**
 * Forgets every address, at sign-out and when a session ends.
 */
export function forgetPictures(): void {
	addresses.clear();
}
