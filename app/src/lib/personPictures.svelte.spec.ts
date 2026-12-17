import { beforeEach, describe, expect, it } from 'vitest';
import {
	forgetPictures,
	pictureAddress,
	rememberOwnPicture,
	rememberPictureAddress,
	rememberPortalPictures,
	rememberPracticePictures
} from './personPictures.svelte.js';

describe('personPictures', () => {
	beforeEach(forgetPictures);

	it('knows no address until a screen has written one', () => {
		expect(pictureAddress('s1')).toBeUndefined();
	});

	it('keeps the address of each Member the Practice session lists, at its version', () => {
		rememberPracticePictures('p1', [
			{ staffId: 's1', version: 'v1' },
			{ staffId: 's2', version: 'v2' }
		]);

		expect(pictureAddress('s1')).toBe('/api/practices/p1/staff/s1/picture?v=v1');
		expect(pictureAddress('s2')).toBe('/api/practices/p1/staff/s2/picture?v=v2');
	});

	it('forgets a Member who no longer has a picture when the session is read again', () => {
		rememberPracticePictures('p1', [{ staffId: 's1', version: 'v1' }]);
		rememberPracticePictures('p1', undefined);

		expect(pictureAddress('s1')).toBeUndefined();
	});

	it('gives a changed picture a new address', () => {
		rememberPracticePictures('p1', [{ staffId: 's1', version: 'v1' }]);
		rememberPracticePictures('p1', [{ staffId: 's1', version: 'v2' }]);

		expect(pictureAddress('s1')).toBe('/api/practices/p1/staff/s1/picture?v=v2');
	});

	it('keeps the signed-in person\'s own picture, and forgets it when there is none', () => {
		rememberOwnPicture('s1', 'v1');
		expect(pictureAddress('s1')).toBe('/api/staff/picture?v=v1');

		rememberOwnPicture('s1', undefined);
		expect(pictureAddress('s1')).toBeUndefined();
	});

	it('keeps a Doula\'s picture under its version for a Client, who is never given a staff id', () => {
		rememberPortalPictures('e1', ['v1', undefined, '']);

		expect(pictureAddress('v1')).toBe('/api/portal/engagements/e1/doula-pictures/v1?v=v1');
		expect(pictureAddress('')).toBeUndefined();
	});

	it('keeps an address under the key a circle asks by', () => {
		rememberPictureAddress('s1', 'blob:preview');

		expect(pictureAddress('s1')).toBe('blob:preview');
	});

	it('forgets every address at sign-out', () => {
		rememberOwnPicture('s1', 'v1');
		rememberPortalPictures('e1', ['v2']);

		forgetPictures();

		expect(pictureAddress('s1')).toBeUndefined();
		expect(pictureAddress('v2')).toBeUndefined();
	});
});
