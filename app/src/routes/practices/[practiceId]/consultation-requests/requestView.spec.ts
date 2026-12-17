import { describe, expect, it } from 'vitest';
import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
import {
	contactFacts,
	decidedFacts,
	dismissWarning,
	keptLine,
	listStatus,
	receivedDay,
	repliedFacts,
	replyLabel,
	requestBadge,
	requestHeading,
	requestLine
} from './requestView.js';

const zone = 'America/New_York';
const now = new Date('2026-12-16T15:00:00Z');
const waiting: ConsultationRequestDetail = {
	requestId: 'r1',
	state: 'waiting',
	name: 'Dana Whitfield',
	email: 'dana@example.com',
	phone: '585-555-0147',
	message: 'Due in March',
	receivedAt: '2026-12-15T15:00:00Z',
	deleteOn: '2027-03-15T15:00:00Z'
};
const replied: ConsultationRequestDetail = { ...waiting, repliedAt: '2026-12-15T20:00:00Z', repliedByName: 'Renata Alvarez' };
const decided = { requestId: 'r1', receivedAt: '2026-12-01T15:00:00Z', decidedAt: '2026-12-03T15:00:00Z', decidedByName: 'Renata Alvarez' };
const clientHref = (clientId: string) => `/clients/${clientId}`;

describe('the words a Consultation Request is drawn with', () => {
	it('heads a request with the name it holds, the Client it became, or what it is', () => {
		expect(requestHeading(waiting)).toBe('Dana Whitfield');
		expect(requestHeading({ ...decided, state: 'added', clientName: 'Dana Pruitt' })).toBe('Dana Pruitt');
		expect(requestHeading({ ...decided, state: 'dismissed' })).toBe('Consultation request');
	});

	it('says when it arrived, naming what it is only where the heading is a name', () => {
		expect(requestLine(waiting, zone, now)).toBe('Consultation request, yesterday');
		expect(requestLine({ ...decided, state: 'expired' }, zone, now)).toBe('Received Dec 1');
		expect(receivedDay(waiting.receivedAt, zone, now)).toBe('Yesterday');
	});

	it('marks a decided request with its state, and a waiting one with none', () => {
		expect(requestBadge(waiting)).toBeUndefined();
		expect(requestBadge({ ...decided, state: 'added' })?.label).toBe('Added as a Client');
		expect(requestBadge({ ...decided, state: 'dismissed' })?.label).toBe('Dismissed');
		expect(requestBadge({ ...decided, state: 'expired' })?.label).toBe('Deleted');
	});

	it('gives the email to write to and the phone to call, and leaves out what is missing', () => {
		expect(contactFacts(waiting)).toEqual([
			{ label: 'Email', icon: 'envelope-simple', value: 'dana@example.com', href: 'mailto:dana@example.com' },
			{ label: 'Phone', icon: 'phone-call', value: '(585) 555-0147', href: 'tel:+15855550147' }
		]);
		expect(contactFacts({ ...decided, state: 'dismissed' })).toEqual([]);
	});

	it('keeps the deletion day quiet until its last two weeks', () => {
		expect(keptLine(waiting, zone, now)).toEqual({ words: 'Kept until Mar 15, 2027', isNear: false });
		expect(keptLine({ ...waiting, deleteOn: '2026-12-26T15:00:00Z' }, zone, now)).toEqual({ words: 'Kept until Dec 26', isNear: true });
		expect(keptLine({ ...decided, state: 'added' }, zone, now)).toBeUndefined();
	});

	it('says who decided a request, when, and what it became', () => {
		expect(decidedFacts(waiting, zone, now, clientHref)).toEqual([]);
		expect(decidedFacts({ ...decided, state: 'added', clientId: 'c9', clientName: 'Dana Pruitt' }, zone, now, clientHref)).toEqual([
			{ label: 'Client', avatar: { name: 'Dana Pruitt' }, value: 'Dana Pruitt', href: '/clients/c9' },
			{ label: 'Added', icon: 'user-check', value: 'Added by Renata Alvarez, Dec 3' }
		]);
		expect(decidedFacts({ ...decided, state: 'added' }, zone, now, clientHref)).toHaveLength(1);
		expect(decidedFacts({ ...decided, state: 'dismissed', dismissalReason: 'duplicate' }, zone, now, clientHref)).toEqual([
			{ label: 'Dismissed', icon: 'eraser', value: 'Dismissed by Renata Alvarez, Dec 3' },
			{ label: 'Reason', icon: 'tag', value: 'Already asked, or a duplicate' }
		]);
		expect(decidedFacts({ ...decided, state: 'dismissed' }, zone, now, clientHref)).toHaveLength(1);
		expect(decidedFacts({ ...decided, state: 'expired', decidedByName: 'DoulaCloud' }, zone, now, clientHref)).toEqual([
			{ label: 'Deleted', icon: 'eraser', value: 'Deleted by DoulaCloud, Dec 3' }
		]);
	});

	it('says a reply was recorded, who recorded it and when, and offers to take it back', () => {
		expect(requestBadge(replied)).toEqual({ label: 'Replied', variant: 'success', icon: 'check' });
		expect(repliedFacts(waiting, zone, now)).toEqual([]);
		expect(repliedFacts(replied, zone, now)).toEqual([
			{ label: 'Replied', icon: 'check-circle', value: 'Replied by Renata Alvarez, Dec 15' }
		]);
		expect(repliedFacts({ ...replied, state: 'added' }, zone, now)).toEqual([]);
		expect(replyLabel(waiting)).toBe('Mark as replied');
		expect(replyLabel(replied)).toBe('Undo reply');
		expect(keptLine(replied, zone, now)).toEqual(keptLine(waiting, zone, now));
	});

	it('states a listed request by the day it arrived, or by the day of its reply', () => {
		expect(listStatus(waiting, zone, now)).toBe('Yesterday');
		expect(listStatus(replied, zone, now)).toBe('Replied by Renata Alvarez, yesterday');
	});

	it('names in the dismiss warning only what the request holds', () => {
		expect(dismissWarning(waiting)).toBe('The name, email, phone and message are deleted. This cannot be undone.');
		expect(dismissWarning({ ...waiting, phone: undefined })).toBe('The name, email and message are deleted. This cannot be undone.');
		expect(dismissWarning({ ...waiting, phone: undefined, message: undefined })).toBe('The name and email are deleted. This cannot be undone.');
	});
});
