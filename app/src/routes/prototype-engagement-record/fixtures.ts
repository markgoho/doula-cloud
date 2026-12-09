// PROTOTYPE (#3026): the record's own typical fixture, moved to today so the
// header says "37 weeks", with the states the header has to survive.
import { jsonResponse } from '#lib/testResponse.js';
import { TYPICAL_DOULAS } from '../typicalPilot.js';
import { contract, fixture, onCallPanel, session, typical } from '../practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
import type { RouteFixture } from '../routeFixture.js';

const DAY_MS = 86_400_000;

function dayFromToday(offset: number): string {
	return new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
}

export const dueDay = dayFromToday(20);
export const onCallFrom = dayFromToday(-1);
export const startedOn = dayFromToday(-70);

const doula = (name: string) => {
	const found = TYPICAL_DOULAS.find((each) => each.name === name)!;
	return { staffId: found.staffId, name: found.name, openVisits: 0 };
};

const typicalData = (typical.props as { data: Record<string, unknown> }).data;

const camille = {
	...typicalData,
	birthOutcome: undefined,
	pregnancyEndedOn: undefined,
	dueDate: dueDay,
	createdAt: `${startedOn}T15:00:00Z`,
	onCallWindow: { from: onCallFrom, to: dayFromToday(34) },
	doulas: [doula('Priya Raman'), doula('Bethany Kroll')]
};

const clientRecord = {
	id: 'client-1',
	givenName: 'Camille',
	familyName: 'Boyd',
	email: 'camille.boyd@example.test',
	phone: '5855550142'
};

const windowEnd = dayFromToday(34);
const at = (offset: number, hour: number) => `${dayFromToday(offset)}T${String(hour).padStart(2, '0')}:00:00Z`;
const gap = (id: string, name: string, from: string, to: string, extra: Record<string, unknown> = {}) => ({
	id,
	engagementId: 'engagement-1',
	staffId: doula(name).staffId,
	staffName: name,
	startsAt: from,
	endsAt: to,
	...extra
});
const days = (name: string, from: number, to = 34) => ({ ...doula(name), onCallFrom: dayFromToday(from), onCallTo: dayFromToday(to) });

// Round 5 (#3029): a Birth Plan the size a Client at 37 weeks has written.
const planFields = [
	['h1', 'section_header', 'Labor and birth'],
	['place', 'short_text', 'Where you plan to give birth'],
	['support', 'long_text', 'Who will be with you'],
	['atmosphere', 'long_text', 'Preferences for atmosphere (music, lighting, etc.)'],
	['movement', 'long_text', 'Moving and positions in labor'],
	['h2', 'section_header', 'Comfort and pain relief'],
	['comfort', 'long_text', 'What helps you when you are in pain'],
	['medication', 'single_select', 'Pain medication'],
	['avoid', 'long_text', 'Anything you want to avoid'],
	['h3', 'section_header', 'If plans change'],
	['cesarean', 'long_text', 'If a cesarean is needed'],
	['transfer', 'long_text', 'If you are moved to another hospital'],
	['decisions', 'short_text', 'Who speaks for you if you cannot'],
	['h4', 'section_header', 'After the birth'],
	['skin', 'single_select', 'Skin to skin'],
	['cord', 'short_text', 'Cord clamping'],
	['feeding', 'single_select', 'Feeding plan'],
	['visitors', 'long_text', 'Visitors'],
	['other', 'long_text', 'Anything else your Doula should know']
].map(([id, type, label], order) => ({ id: `bp-${id}`, type, label, order, ...(type === 'single_select' && { options: ['Yes', 'No', 'Not sure yet'] }) }));

const planAnswers = {
	'bp-place': 'Highland Hospital, Family Maternity Center',
	'bp-support': 'My partner Devon the whole time. My mother Lorraine in the waiting room until the baby is here, then with us.',
	'bp-atmosphere': 'Low lights and the playlist Devon made. As few people in the room as the staff can manage. Please ask before students come in.',
	'bp-movement': 'I want to walk and use the tub for as long as I can. I do not want to be on my back to push unless there is a reason.',
	'bp-comfort': 'Counter pressure on my lower back, a cold cloth, and someone counting with me. I go quiet when it gets hard; that does not mean stop.',
	'bp-medication': 'Not sure yet',
	'bp-avoid': 'Please do not offer the epidural. I will ask if I want it. No Pitocin without talking it through with Devon and me first.',
	'bp-cesarean': 'Devon stays with me. Clear drape if they have one. Baby to my chest in the operating room if we are both well.',
	'bp-decisions': 'Devon Boyd, (585) 555-0188',
	'bp-skin': 'Yes',
	'bp-cord': 'Wait until it stops pulsing',
	'bp-feeding': 'Yes',
	'bp-visitors': 'Nobody but Devon and my mother for the first day.'
};

const careFields = [
	['h1', 'section_header', 'Before this pregnancy'],
	['births', 'long_text', 'Earlier births and how they went'],
	['health', 'long_text', 'Health and this pregnancy'],
	['h2', 'section_header', 'At home'],
	['people', 'long_text', 'Who is at home and who helps'],
	['house', 'long_text', 'Getting in: parking, door, pets'],
	['h3', 'section_header', 'What to watch for'],
	['worries', 'long_text', 'Worries and what sets them off'],
	['team', 'long_text', 'The care team and how it has gone'],
	['h4', 'section_header', 'After the birth'],
	['feeding', 'long_text', 'Feeding last time'],
	['mood', 'long_text', 'Mood after the last birth'],
	['help', 'short_text', 'Help lined up for the first two weeks']
].map(([id, type, label], order) => ({ id: `cp-${id}`, type, label, order }));

const richCarePlan = {
	engagementId: 'engagement-1',
	planType: 'care_plan',
	templateName: 'Care Plan',
	fields: careFields,
	answers: {
		'cp-births': 'One, three years ago at the same hospital. Induced at 41 weeks, 26 hours, epidural at hour 20 that she did not want and felt talked into. Healthy baby. She calls it "the birth that happened to me".',
		'cp-health': 'Uncomplicated. Mild anemia, on iron since week 28. Swelling in the feet from week 35; blood pressure normal at every check.',
		'cp-people': 'Devon (partner), works days at the university, can leave at any time. Jonah, 3. Camille\'s mother Lorraine is 20 minutes away and takes Jonah when labor starts.',
		'cp-house': 'Second floor, side door on Meigs. Park on the street, not the shared driveway. One dog, Biscuit, friendly and loud; Devon puts him in the back room.',
		'cp-worries': 'Being rushed, and being offered medication more than once. She goes quiet when she is overwhelmed; Devon reads it as fine. Ask her directly.',
		'cp-team': 'Midwife group at Highland, has seen four of the six. Likes Dana. Did not feel heard by the on-call OB at her 36-week visit.',
		'cp-feeding': 'Breastfed for five months with a rough first three weeks; wants a lactation visit booked before discharge this time.'
	},
	lastEdited: { at: at(-9, 23), by: 'Priya Raman' },
	createdAt: at(-58, 20),
	createdBy: 'Priya Raman'
};

const richPlan = {
	engagementId: 'engagement-1',
	planType: 'birth_plan',
	fields: planFields,
	answers: planAnswers,
	started: { at: `${dayFromToday(-60)}T15:00:00Z`, by: 'Priya Raman' },
	lastEdited: { at: `${dayFromToday(-6)}T15:00:00Z`, by: 'Priya Raman' },
	clientAcknowledgedAt: `${dayFromToday(-4)}T15:00:00Z`
};

type OnCallAnswer =Record<string, unknown> | 'refused' | 'loading';

// Round 4 (#3028): each on-call state a pane has to survive, coherent with its header.
const priyaOut = gap('gap-1', 'Priya Raman', at(0, 22), at(1, 13), { reason: 'At another birth' });
const onCallStates = {
	nobody: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', 6)],
		gaps: [priyaOut],
		tonight: { holders: [], isNobody: true }
	},
	calm: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', 6)],
		gaps: [],
		tonight: { holders: [{ staffId: doula('Priya Raman').staffId, name: 'Priya Raman' }], isNobody: false }
	},
	covered: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1), days('Bethany Kroll', -1)],
		gaps: [{ ...priyaOut, coveringStaffId: doula('Bethany Kroll').staffId, coveringStaffName: 'Bethany Kroll' }],
		tonight: { holders: [{ staffId: doula('Bethany Kroll').staffId, name: 'Bethany Kroll', coveringFor: 'Priya Raman' }], isNobody: false }
	},
	busy: {
		...onCallPanel,
		window: { start: onCallFrom, end: windowEnd },
		doulas: [days('Priya Raman', -1, 12), days('Bethany Kroll', 6), days('Marisol Terrazas', 10, 24), { ...doula('Charlene Boateng') }],
		gaps: [
			priyaOut,
			gap('gap-2', 'Bethany Kroll', at(9, 14), at(11, 14), { coveringStaffId: doula('Marisol Terrazas').staffId, coveringStaffName: 'Marisol Terrazas', reason: 'Out of town' }),
			gap('gap-3', 'Marisol Terrazas', at(18, 12), at(19, 2))
		],
		tonight: { holders: [], isNobody: true }
	},
	before: {
		...onCallPanel,
		window: { start: dayFromToday(39), end: dayFromToday(74) },
		doulas: [days('Priya Raman', 39, 74), days('Bethany Kroll', 39, 74)],
		gaps: []
	}
} satisfies Record<string, OnCallAnswer>;

function onCallFor(detail: Record<string, unknown>): Record<string, unknown> {
	const doulas = detail.doulas as { staffId: string; name: string }[];
	if (detail.birthOutcome) return { ...onCallPanel, window: undefined, noWindowReason: 'completed', doulas, gaps: [] };
	if (!detail.dueDate) return { ...onCallPanel, window: undefined, noWindowReason: doulas.length > 0 ? 'no_due_date' : 'no_due_date_no_doula', doulas, gaps: [] };
	if (doulas.length === 0) return { ...onCallPanel, window: undefined, noWindowReason: 'nobody_attached', doulas, gaps: [] };
	return onCallStates.nobody;
}

// The typical answer for a path, with fields the BFF adds for a record in care.
async function with_(path: string, extra: Record<string, unknown>): Promise<Response> {
	const answer = await typical.respond!(path);
	return jsonResponse({ ...((await answer.json()) as Record<string, unknown>), ...extra });
}

export interface Scenario {
	key: string;
	name: string;
	fixture: RouteFixture;
	onCallFrom: string;
}

function scenario(
	key: string,
	name: string,
	detail: Record<string, unknown>,
	client: Record<string, unknown> = clientRecord,
	onCall?: OnCallAnswer
): Scenario {
	const served = { ...detail, session: undefined };
	return {
		key,
		name,
		onCallFrom: (detail.onCallWindow as { from: string } | undefined)?.from ?? onCallFrom,
		fixture: {
			...fixture,
			...typical,
			name,
			props: { data: detail },
			respond: (path: string) => {
				if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(served);
				if (/\/clients\/client-1$/.test(path)) return jsonResponse(client);
				if (path.endsWith('/on-call')) {
					if (onCall === 'refused') return jsonResponse({ code: 'internal' }, 500);
					if (onCall === 'loading') return new Promise<Response>(() => {});
					return jsonResponse(onCall ?? onCallFor(detail));
				}
				if (path.endsWith('/plans/care_plan') && key !== 'care-none') return jsonResponse(richCarePlan);
				if (path.endsWith('/plans/birth_plan')) {
					if (key === 'plan-none') return jsonResponse('not found', 404);
					if (key === 'plan-draft') {
						const { 'bp-place': place, 'bp-support': support, 'bp-feeding': feeding } = planAnswers;
						return jsonResponse({ ...richPlan, answers: { 'bp-place': place, 'bp-support': support, 'bp-feeding': feeding }, clientAcknowledgedAt: undefined });
					}
					return jsonResponse(richPlan);
				}
				if (path.endsWith('/contract')) {
					if (key === 'contract-none') return jsonResponse('not found', 404);
					const own = {
						...contract,
						values: {
							...contract.values,
							practice_name: 'Rooted Birth Collective',
							client_name: 'Camille Boyd',
							engagement_start_date: dayFromToday(-110),
							engagement_end_date: dayFromToday(62)
						},
						amountChangedAt: undefined,
						earlier: [],
						voidRequests: []
					};
					const sent = { at: at(-108, 15), by: 'Renata Alvarez' };
					if (key === 'contract-draft') return jsonResponse({ ...own, status: 'draft', hasSignedPdf: false, sent: undefined, signed: undefined });
					if (key === 'contract-sent') return jsonResponse({ ...own, status: 'sent', hasSignedPdf: false, sent: { at: at(-3, 15), by: 'Renata Alvarez' }, signed: undefined });
					const signed = { ...own, sent, signed: { at: at(-106, 20), by: 'Camille Boyd' } };
					if (key === 'contract-asked') {
						return jsonResponse({
							...signed,
							voidRequests: [{ id: 'void-1', requestedBy: doula('Priya Raman').staffId, requestedByName: 'Priya Raman', reason: 'Camille is moving to Buffalo in January and has asked to end the agreement after the birth visit.', status: 'open', createdAt: at(-2, 16) }]
						});
					}
					return jsonResponse(signed);
				}
				if (path.includes('/activity')) {
					return jsonResponse({
						items: key === 'activity-none' ? [] : [
							{ action: 'message_sent', detail: 'Message sent to Camille', actorKind: 'staff', actorName: 'Priya Raman', createdAt: at(0, 14) },
							{ action: 'on_call_started', detail: 'On call started', actorKind: 'staff', actorName: 'DoulaCloud', createdAt: at(0, 9) },
							{ action: 'message_received', detail: 'Message from Camille', actorKind: 'staff', actorName: 'Camille Boyd', createdAt: at(-1, 20) },
							{ action: 'offer_sent', detail: 'Offer sent to nora.whitfield@example.com, $900.00', actorKind: 'staff', actorName: 'Renata Alvarez', createdAt: at(-2, 16) },
							{ action: 'visit_logged', detail: 'Prenatal Visit recorded', actorKind: 'staff', actorName: 'Priya Raman', createdAt: at(-4, 11) },
							{ action: 'payment_recorded', detail: 'Payment of $1,500.00 recorded on Invoice 2, check', actorKind: 'staff', actorName: 'Renata Alvarez', createdAt: at(-6, 15) },
							{ action: 'birth_plan_read', detail: 'Birth Plan read', actorKind: 'staff', actorName: 'Priya Raman', createdAt: at(-12, 10) },
							{ action: 'birth_plan_shared', detail: 'Birth Plan shared by Camille', actorKind: 'staff', actorName: 'Camille Boyd', createdAt: at(-12, 9) },
							{ action: 'invoice_raised', detail: 'Invoice 2 sent, $1,500.00, due Dec 15', actorKind: 'staff', actorName: 'Renata Alvarez', createdAt: at(-20, 13) },
							{ action: 'offer_accepted', detail: 'Bethany Kroll accepted the Offer, $900.00', actorKind: 'staff', actorName: 'Bethany Kroll', createdAt: at(-40, 22) },
							{ action: 'offer_sent', detail: 'Offer sent to Bethany Kroll, $900.00', actorKind: 'staff', actorName: 'Renata Alvarez', createdAt: at(-41, 10) },
							{ action: 'offer_declined', detail: 'Lena Vasquez declined the Offer', actorKind: 'staff', actorName: 'Lena Vasquez', createdAt: at(-42, 22) },
							{ action: 'contract_signed', detail: 'Contract signed by Camille', actorKind: 'staff', actorName: 'Camille Boyd', createdAt: at(-60, 12) },
							{ action: 'contract_sent', detail: 'Contract sent to Camille', actorKind: 'staff', actorName: 'Renata Alvarez', createdAt: at(-62, 15) }
						],
						hasMore: false
					});
				}
				if (path.endsWith('/doula-fees')) {
					return jsonResponse({
						items: key === 'fees-none' ? [] : [
							{ attachmentId: 'a-1', doulaName: 'Bethany Kroll', amountCents: 90_000, acceptedOn: dayFromToday(-40) },
							{ attachmentId: 'a-2', doulaName: 'Marisol Ortiz', amountCents: 60_000, acceptedOn: dayFromToday(-98), endedOn: dayFromToday(-46), paid: { id: 'p-1', amountCents: 60_000, method: 'other', note: 'Zelle, reference DC-1102.', paidOn: dayFromToday(-37), recordedBy: 'Renata Alvarez', recordedAt: at(-37, 15) } }
						]
					});
				}
				if (path.endsWith('/offers') && key !== 'offers-none') {
					const offer = (id: number, state: string, offered: number, extra: Record<string, unknown>) => ({
						offerId: `offer-${id}`,
						state,
						clientFirstInitial: 'C',
						clientArea: 'Brighton',
						dueDate: dueDay,
						amountCents: 90_000,
						terms: 'Backup for the birth, on call from 38 weeks. Paid within 14 days of the birth.',
						employmentType: 'contractor',
						offeredAt: at(offered, 15),
						expiresAt: at(offered + 7, 15),
						...extra
					});
					return jsonResponse({
						items: [
							offer(3, 'offered', -2, { targetAddress: 'nora.whitfield@example.com' }),
							offer(2, 'accepted', -41, { targetName: 'Bethany Kroll', decidedAt: at(-40, 14) }),
							offer(1, 'declined', -44, { targetName: 'Lena Vasquez', decidedAt: at(-42, 22), amountCents: 80_000 })
						]
					});
				}
				if (path.endsWith('/contract/invoices')) {
					const invoice = (n: number, raised: number, due: number, extra: Record<string, unknown> = {}) => ({
						id: `invoice-${n}`,
						contractId: 'contract-1',
						status: 'open',
						amountCents: 100_000,
						currency: 'usd',
						createdAt: at(raised, 15),
						raisedOn: dayFromToday(raised),
						dueOn: dayFromToday(due),
						reference: `4F2C9A1B-000${n}`,
						billingMode: 'stripe',
						refundedCents: 0,
						refundableCents: 0,
						reversible: false,
						daysOverdue: 0,
						...extra
					});
					const card = (n: number, paid: number, extra: Record<string, unknown> = {}) => ({
						status: 'paid',
						paidOn: dayFromToday(paid),
						activePaymentId: `payment-${n}`,
						activePaymentKind: 'stripe',
						refundableCents: 100_000,
						...extra
					});
					const check = (n: number, paid: number, note: string) => ({
						status: 'paid',
						paidOn: dayFromToday(paid),
						reference: `INV-00${10 + n}`,
						billingMode: 'by_hand',
						activePaymentId: `payment-${n}`,
						activePaymentKind: 'manual',
						activePaymentMethod: 'check',
						activePaymentNote: note,
						refundableCents: 100_000,
						reversible: true
					});
					const answer = (items: unknown[], billedCents: number, owed: Record<string, unknown>) =>
						jsonResponse({ items, hasMore: false, contractBilling: { priceCents: 450_000, billedCents, unbilledCents: 450_000 - billedCents }, owed });
					const deposit = invoice(1, -105, -91, card(1, -104, { refundedCents: 15_000, refundableCents: 85_000 }));
					const second = invoice(2, -60, -30, check(2, -34, 'Check 2041 from Devon, deposited at the credit union.'));
					if (key === 'invoices-none') return answer([], 0, { owedCents: 0, overdueCents: 0 });
					if (key === 'invoices-overdue') {
						return answer(
							[invoice(3, -39, -9, { reference: 'INV-0013', billingMode: 'by_hand', daysOverdue: 9 }), second, deposit],
							300_000,
							{ owedCents: 100_000, overdueCents: 100_000, oldestOverdueOn: dayFromToday(-9) }
						);
					}
					if (key === 'invoices-settled') {
						return answer(
							[
								invoice(5, -20, -6, { amountCents: 150_000, ...card(5, -12, { refundableCents: 150_000 }) }),
								invoice(4, -30, -16, { amountCents: 150_000, status: 'void', reference: 'INV-0014', billingMode: 'by_hand' }),
								invoice(3, -45, -15, card(3, -40)),
								second,
								deposit
							],
							450_000,
							{ owedCents: 0, overdueCents: 0 }
						);
					}
					if (key === 'invoices-plan') {
						return answer(
							[
								invoice(9, -5, 25, { amountCents: 50_000 }),
								...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => invoice(n, -5 - (9 - n) * 13, 25 - (9 - n) * 13, { amountCents: 50_000, ...card(n, -3 - (9 - n) * 13, { refundableCents: 50_000 }) }))
							],
							450_000,
							{ owedCents: 50_000, overdueCents: 0, nextDueOn: dayFromToday(25) }
						);
					}
					return answer([invoice(3, -16, 14), second, deposit], 300_000, { owedCents: 100_000, overdueCents: 0, nextDueOn: dayFromToday(14) });
				}
				if (path.includes('/messages') && key !== 'messages-none') {
					const said = (id: number, who: string | undefined, offset: number, hour: number, body: string) => ({
						messageId: `message-${id}`,
						senderType: who ? 'staff' : 'client',
						senderId: who ? doula(who).staffId : 'client-1',
						senderName: who ?? 'Camille',
						body,
						createdAt: at(offset, hour)
					});
					return jsonResponse({
						items: [
							said(9, undefined, 0, 11, 'Also, I have been having tightenings since about 5 this morning. Not painful, maybe every 20 minutes. Is that something or nothing? Devon wants to know if he should stay home from work.'),
							said(8, undefined, -1, 23, 'Thursday at 2 works. Can we go over what to do if my water breaks at night?'),
							said(7, 'Priya Raman', -1, 20, 'Does Thursday at 2 still work for our last visit before the birth? I will bring the rebozo.'),
							said(6, undefined, -8, 15, 'Appointment went fine. Blood pressure is normal, they said the swelling is ordinary. Baby is head down.'),
							said(5, 'Priya Raman', -9, 22, 'Good to see you both today. Remember to mention the swelling at Thursday\'s appointment, and text me after.'),
							said(4, 'Bethany Kroll', -30, 21, 'Lovely to meet you both. The comfort measures handout is in your portal under the birth plan.'),
							said(3, undefined, -31, 14, 'That is fine, thank you for telling me.'),
							said(2, 'Priya Raman', -31, 13, 'I am away the weekend of the 8th, so Bethany will come for your visit. She has read your notes and your birth plan.'),
							said(1, undefined, -58, 19, 'Thank you for today. I feel a lot better about all of it.')
						],
						hasMore: false
					});
				}
				if (path.includes('/visits') && key !== 'visits-none') {
					const visit = (id: string, name: string, offset: number, notes?: string) => ({
						visitId: id,
						staffId: doula(name).staffId,
						staffName: name,
						createdAt: at(offset - 5, 15),
						scheduledAt: at(offset, 19),
						type: 'prenatal',
						...(notes && { notes })
					});
					const upcoming = visit('visit-next', 'Priya Raman', 2);
					return jsonResponse({
						items: [
							upcoming,
							visit(
								'visit-3',
								'Priya Raman',
								-9,
								'Went through the birth plan line by line with Camille and Devon. She is firm on no epidural unless she asks; Devon knows to back her up if staff offer it. Practiced counter pressure and the hip squeeze with Devon until he had it. She is sleeping badly and her feet are swelling by evening; told her to mention the swelling at Thursday\'s appointment. Hospital bag is packed. Next time: go over when to call me and what early labor at home looks like.'
							),
							visit(
								'visit-2',
								'Bethany Kroll',
								-30,
								'Covered for Priya. Talked about Camille\'s first birth and what she wants to be different: she felt rushed and not listened to. Devon was quiet but asked good questions about what he can do. Left the comfort measures handout.'
							),
							visit('visit-1', 'Priya Raman', -58, 'First visit. Met Camille and Devon at home. Went over what I do and do not do, how on call works from 37 weeks, and how to reach me. She wants to labor at home as long as she can.')
						],
						hasMore: false,
						next: upcoming
					});
				}
				if (path.includes('/visits')) {
					return with_(path, {
						next: { visitId: 'visit-next', staffId: doula('Priya Raman').staffId, staffName: 'Priya Raman', createdAt: `${dayFromToday(-3)}T15:00:00Z`, scheduledAt: `${dayFromToday(2)}T19:00:00Z`, type: 'prenatal' }
					});
				}
				return typical.respond!(path);
			}
		} as RouteFixture
	};
}

const doulaSession = { ...session, staffId: doula('Priya Raman').staffId, roles: ['doula'], isContractor: false };

const far = { ...camille, dueDate: dayFromToday(60), onCallWindow: { from: dayFromToday(39), to: dayFromToday(74) } };

export const scenarios: Scenario[] = [
	scenario('owner', 'Nobody tonight, as an Owner', camille),
	scenario('calm', 'Priya on call tonight', camille, clientRecord, onCallStates.calm),
	scenario('covered', 'Bethany covering for Priya', camille, clientRecord, onCallStates.covered),
	scenario('doula', 'Nobody tonight, as a Doula (Priya)', { ...camille, hasDoulaFees: false, hasOffers: false, session: doulaSession }),
	scenario(
		'many',
		'Four Doulas, three gaps, a long name',
		{
			...camille,
			clientDisplayName: 'Anne-Marie Ochieng-Whitfield',
			clientName: 'Anne-Marie',
			doulas: [doula('Priya Raman'), doula('Bethany Kroll'), doula('Marisol Terrazas'), doula('Charlene Boateng')]
		},
		clientRecord,
		onCallStates.busy
	),
	scenario('before', 'Before the on-call days', far, clientRecord, onCallStates.before),
	scenario('contract-none', 'Contract: none yet', camille),
	scenario('contract-draft', 'Contract: a Draft', camille),
	scenario('contract-sent', 'Contract: sent, not signed', camille),
	scenario('contract-asked', 'Contract: signed, Priya asked to void it', camille),
	scenario('offers-none', 'Offers: nobody offered yet', camille),
	scenario('invoices-none', 'Invoices: none yet', camille),
	scenario('invoices-overdue', 'Invoices: one 9 days overdue, by hand', camille),
	scenario('invoices-settled', 'Invoices: all billed, one void', camille),
	scenario('invoices-plan', 'Invoices: nine installments', camille),
	scenario('plan-draft', 'Birth Plan: 3 of 14 answered, not read', camille),
	scenario('plan-none', 'Birth Plan: not started', camille),
	scenario('refused', 'On call could not be read', camille, clientRecord, 'refused'),
	scenario('loading', 'On call still loading', camille, clientRecord, 'loading'),
	scenario('no-due', 'No due date yet', { ...camille, dueDate: undefined }),
	scenario('no-doula', 'No Doula yet, no phone', { ...camille, doulas: [] }, { ...clientRecord, phone: '' }),
	scenario('born', 'After the birth', { ...camille, birthOutcome: 'live_birth', pregnancyEndedOn: dayFromToday(-9), dueDate: dayFromToday(-6) }),
	scenario('activity-none', 'Activity: nothing yet', camille),
	scenario('fees-none', 'Doula fees: no agreed fee', camille),
	scenario('loss', 'After a loss', { ...camille, birthOutcome: 'loss', pregnancyEndedOn: dayFromToday(-12) })
];
