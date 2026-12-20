/**
 * A Client's detail read (ADR-0017): her twelve structural columns, her
 * Practice-defined layer resolved live against the current Client Field
 * Template, her Engagements, and her merged history -- mirrors the Go
 * BFF's client.DetailResponse (api/internal/client/detail.go). Decoupled
 * from SvelteKit and the DOM so it can be unit-tested directly, the same
 * seam client.ts's list/create orchestration uses.
 */

import type { Fetcher } from './fetcher.js';
import type { ClientStanding } from './clientStanding.js';
import type { PortalAccessState, PortalInviteDelivery } from './portalInvite.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readJson } from './readJson.js';

/**
A Client's structural core, Record-shaped -- mirrors client.Record.
*/
export interface ClientRecord {
	id: string;
	givenName: string;
	familyName: string;
	preferredName: string;
	email: string;
	phone: string;
	addressLine1: string;
	addressLine2: string;
	addressLocality: string;
	addressRegion: string;
	addressPostalCode: string;
	dateOfBirth: string;
	/** Her Practice-defined values, raw -- mirrors client.Record's
	 * FieldValues. This screen reads it only to echo it back unedited on
	 * a save (#495): EditHandler's PUT replaces field_values wholesale
	 * (client/db.go's updateClient), so a save that sent nothing here
	 * would silently wipe her Practice-defined values. Untyped because
	 * this layer never interprets it, only carries it. */
	fieldValues?: unknown;
}

/** One Practice-defined field, resolved live against the current Client
 * Field Template -- mirrors client.ResolvedField. `value` is absent for
 * a blank active field; an archived field a Client still holds a value
 * under carries `note`. */
export interface ResolvedField {
	fieldId: string;
	label: string;
	type: string;
	value?: unknown;
	note?: string;
}

/** One of a Client's Engagements, past or present -- mirrors
 * client.EngagementSummary. `endedAt` is the instant a completed one was
 * completed (#2143), absent while it is open and absent for a completed
 * one the ledger holds no completion for. */
export interface EngagementSummary {
	engagementId: string;
	kind: string;
	status: string;
	createdAt: string;
	endedAt?: string;
}

/**
One Doula on an Engagement -- mirrors client.EngagementDoula.
*/
export interface EngagementDoula {
	name: string;
}

/** An Engagement's Contract state, with the day it was reached where the
 * record draws one -- mirrors client.EngagementContract (#2754, #3214).
 * `voidedByErasure` is set for a Contract the Client's erasure voided. */
export type EngagementContract =
	| { state: 'draft' }
	| { state: 'sent'; sentAt: string }
	| { state: 'signed'; signedAt: string }
	| { state: 'voided'; voidedByErasure?: boolean };

/** One Engagement on the detail read with its standing -- mirrors
 * client.RecordEngagement (#2754). The money fields are absent for a
 * contractor Doula (ADR-0008). */
export interface RecordEngagement extends EngagementSummary {
	dueDate?: string;
	birthOutcome?: string;
	pregnancyEndedOn?: string;
	doulas?: EngagementDoula[];
	contract?: EngagementContract;
	/**
	The soonest Visit to come, absent on ended care and with none booked.
	*/
	nextVisitAt?: string;
	/**
	The Client's Messages since the last Staff one on its thread.
	*/
	newMessages?: number;
	owedCents?: number;
	overdueCents?: number;
	oldestOverdueDays?: number;
	owedDueAt?: string;
}

/** The days her portal invite reached each stage, each absent until it
 * happened; the object is absent for a Client never invited. */
export interface PortalInviteDates {
	sentAt?: string;
	acceptedAt?: string;
	expiresAt?: string;
}

/** What the Client owes across every Engagement, finished ones included --
 * mirrors client.OwedTotal. Absent for a contractor Doula. */
export interface OwedTotal {
	cents: number;
	oldestOverdueDays: number;
}

/** Waiting and still-standing refused Engagement Requests -- mirrors
 * client.RecordRequests (#2754). */
export interface RecordRequests {
	waiting: EngagementRequestSummary[];
	refused: EngagementRequestSummary[];
}

/** The request half of an Activity entry -- mirrors
 * client.RecordActivityRequest. */
export interface RecordActivityRequest {
	requestId: string;
	kind: string;
	state: string;
	decidedByName?: string;
	reason?: string;
	engagementId?: string;
}

/** One line of a Client's Activity -- mirrors client.RecordActivityEntry
 * (#2754). `changed` names the facts touched by stable key and
 * `changedQuestions` the Practice's questions by label; the values before
 * and after are never sent. */
export interface RecordActivityEntry {
	id: string;
	at: string;
	event: string;
	actorName: string;
	actorStaffId?: string;
	actorKind: string;
	changed?: string[];
	added?: string[];
	removed?: string[];
	changedQuestions?: string[];
	addedQuestions?: string[];
	removedQuestions?: string[];
	moved?: RecordActivityMoved;
	unreadable?: boolean;
	fromMergedRecord?: string;
	request?: RecordActivityRequest;
}

export interface RecordActivityMoved {
	engagements: number;
	engagementRequests: number;
	consultationRequests: number;
	portalAccounts: number;
	revokedInvitations: number;
	notes: number;
}

/** One page of the Activity read -- mirrors client.RecordActivityPage; the
 * cursor convention of docs/api-design.md section 4. */
export interface RecordActivityPage {
	items: RecordActivityEntry[];
	nextCursor?: string;
	hasMore: boolean;
}

/**
One fact of the record a merge leaves -- mirrors client.MergeFact.
*/
export interface MergeFact {
	key: string;
	value: string;
	from?: 'joined' | 'kept';
}

/** One Practice question on the record a merge leaves -- mirrors
 * client.MergeQuestion. */
export interface MergeQuestion {
	fieldId: string;
	label: string;
	value?: unknown;
	from?: 'joined' | 'kept';
}

/** What a merge would do, read without doing it -- mirrors
 * client.MergePreview (#2754). */
export interface MergePreview {
	keptClientId: string;
	joinedClientId: string;
	openRecordIsKept: boolean;
	facts: MergeFact[];
	questions: MergeQuestion[];
	moves: {
		engagements: number;
		engagementRequests: number;
		consultationRequests: number;
		portalAccounts: number;
		revokedInvitations: number;
		notes: number;
	};
	waitingInviteRevoked: boolean;
	pendingRequestKind?: string;
}

/** One engagement_requests row -- mirrors client.RequestSummary.
 * `decidedBy`/`decidedByName` are absent while the Request is pending. */
export interface EngagementRequestSummary {
	requestId: string;
	kind: string;
	dueDate?: string;
	state: string;
	requestedBy: string;
	requestedByName: string;
	requestedAt: string;
	decidedBy?: string;
	decidedByName?: string;
	decidedAt?: string;
	reason?: string;
	engagementId?: string;
	doulaStaffId?: string;
	doulaName?: string;
}

/** One record absorbed into this Client, and the plaintext audit of the
 * act that absorbed it (#813) -- mirrors client.MergedRecord. `mergedAt`
 * and `mergedByName` are columns rather than a sealed diff precisely so
 * they still answer "how did this record come to be?" after an erasure
 * has shredded both Clients' keys. */
export interface MergedRecord {
	mergedAt: string;
	mergedByName?: string;
}

/**
The writes the reader may make on a Client record -- mirrors client.RecordCan.
*/
export interface ClientCan {
	changeDetails: boolean;
	startWork: boolean;
	join: boolean;
}

/**
A Client's full detail read -- mirrors client.DetailResponse.
*/
export interface ClientDetail extends ClientRecord {
	resolvedFields: ResolvedField[];
	engagements: RecordEngagement[];
	/** When the record was made (#2754), what "Client since" reads. Absent
	 * on a merged record's redirect. */
	createdAt?: string;
	/** What she owes across every Engagement. Absent for a contractor Doula
	 * (ADR-0008) and on a merged record's redirect. */
	owed?: OwedTotal;
	/**
	Her waiting and still-standing refused requests.
	*/
	requests?: RecordRequests;
	/** The record's one named standing -- mirrors clientstanding.Standing.
	 * What a screen asks (through `clientStanding.ts`) to decide whether
	 * the record can take a write; present on every response. */
	standing: ClientStanding;
	/**
	The Consultation Requests this Client was added from (#3177). Owner and Admin only: absent for a Doula.
	*/
	consultationRequests?: { requestId: string; receivedAt: string }[];
	/** When this Client's data was erased on her own request (ADR-0027),
	 * absent for every Client who has not asked. A screen reads it to
	 * explain why her record shows a placeholder instead of a name, and
	 * why editing her is refused. */
	erasedAt?: string;
	/** Her portal-invite state, the same two facts a Clients list row
	 * carried until #2022 moved them here -- absent status is "never
	 * invited", and `emailSuppressed` is a blocked address (#785). */
	portalInviteStatus?: PortalAccessState;
	portalInviteDelivery?: PortalInviteDelivery;
	portalInvite?: PortalInviteDates;
	emailSuppressed?: boolean;
	/** What the reader may do on this record, decided by the BFF so the
	 * screen draws exactly those controls. Absent on a merged record's
	 * redirect. */
	can?: ClientCan;
	/** The survivor's id, present only once this row has been absorbed
	 * into another Client (ADR-0017's amendment, #814). Every other field
	 * on this response is meaningless placeholder data when this is set
	 * -- the Go handler returns only `{id, mergedInto}` -- so a reader
	 * redirects to the survivor rather than rendering anything here. */
	mergedInto?: string;
	/** Every record absorbed into this one (#813, ADR-0040), oldest merge
	 * first. Absent for the ordinary Client, which is almost all of them.
	 * A screen reads it to say the record was combined, when, and by
	 * whom -- and to explain why the history below carries two trails
	 * rather than one. */
	mergedFrom?: MergedRecord[];
}

/**
A refused detail read, with the status the BFF answered, so the screen can tell a Client
that is not there from a read that failed.
*/
export class ClientReadError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

/** Loads one Client's full detail read. Throws with the response body
 * text on a non-2xx response, mirroring loadClients' error-surfacing
 * convention. */
export async function loadClientDetail(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ClientDetail> {
	const response = await fetcher(`/api/practices/${practiceId}/clients/${clientId}`);
	if (!response.ok) {
		throw new ClientReadError(await apiErrorMessage(response), response.status);
	}
	return readJson(response);
}

/**
One page of a Client's Activity, thirty entries, newest first.
*/
export async function loadClientActivityPage(
	fetcher: Fetcher,
	practiceId: string,
	clientId: string,
	cursor: string
): Promise<RecordActivityPage> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`/api/practices/${practiceId}/clients/${clientId}/activity${query}`);
	if (!response.ok) {
		throw new ClientReadError(await apiErrorMessage(response), response.status);
	}
	return readJson(response);
}

/** Renders a resolved Practice-defined field's stored value as text, per
 * ADR-0001's field-type palette -- a `section_header` carries no value
 * and is never passed here. Undefined/null (a blank active field) reads
 * as an empty string, so the row still renders, blank, per ADR-0017's
 * "every active field appears even when blank". */
export function resolvedFieldValueText(field: ResolvedField): string {
	if (field.value === undefined || field.value === null) {
		return '';
	}
	if (field.type === 'checkbox') {
		return field.value === true ? 'Yes' : 'No';
	}
	if (field.type === 'multi_select') {
		return Array.isArray(field.value) ? field.value.join(', ') : storedValueText(field.value);
	}
	return storedValueText(field.value);
}

function storedValueText(value: unknown): string {
	if (typeof value === 'string') return value;
	return String(value);
}

/** One run of a Practice's own fields on the Client hub: the fields
 * between two `section_header`s, under that header's label. */
export interface ResolvedFieldGroup {
	/** Unset for the fields before the first header, which the Practice
	 * put under no heading of its own. */
	heading?: string;
	fields: ResolvedField[];
}

/**
 * A Client's Practice-defined fields, as the summary lists the hub draws
 * them in (#2051): one list per section, so the values of one section
 * line up in one column and the section reads as one group (the Law of
 * Uniform Connectedness). A header with no field under it is dropped, as
 * intake's own `intakeSections` drops it: a heading over nothing says the
 * Practice asks something it does not.
 */
export function resolvedFieldGroups(fields: ResolvedField[]): ResolvedFieldGroup[] {
	const groups: ResolvedFieldGroup[] = [];
	let current: ResolvedFieldGroup = { fields: [] };
	for (const field of fields) {
		if (field.type === 'section_header') {
			if (current.fields.length > 0) groups.push(current);
			current = { heading: field.label, fields: [] };
			continue;
		}
		current.fields.push(field);
	}
	if (current.fields.length > 0) groups.push(current);
	return groups;
}
