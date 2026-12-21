/**
 * A Client's detail read (ADR-0017): her twelve structural columns, her
 * Practice-defined layer resolved live against the current Client Field
 * Template, her Engagements, and her merged history. The shapes are the
 * generated BFF types (ADR-0081), named here for the screens that read them.
 * Decoupled from SvelteKit and the DOM so it can be unit-tested directly, the
 * same seam client.ts's list/create orchestration uses.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type {
	ClientDetailResponse,
	ClientEngagementContract,
	ClientEngagementDoula,
	ClientEngagementSummary,
	ClientMergedRecord,
	ClientMergeFact,
	ClientMergePreview,
	ClientMergeQuestion,
	ClientOwedTotal,
	ClientPortalInviteDates,
	ClientRecord as BffClientRecord,
	ClientRecordActivityEntry,
	ClientRecordActivityPage,
	ClientRecordActivityRequest,
	ClientRecordCan,
	ClientRecordEngagement,
	ClientRecordRequests,
	ClientRequestSummary,
	ClientResolvedField,
	ClientmovedCounts
} from './bff.generated.js';

const DETAIL = 'GET /api/practices/{practiceId}/clients/{clientId}' as const;
const ACTIVITY = 'GET /api/practices/{practiceId}/clients/{clientId}/activity' as const;

/**
A Client's structural core, Record-shaped -- mirrors client.Record.
*/
export type ClientRecord = BffClientRecord;

/** One Practice-defined field, resolved live against the current Client
 * Field Template. `value` is null for a blank active field; an archived
 * field a Client still holds a value under carries `note`. */
export type ResolvedField = ClientResolvedField;

/** One of a Client's Engagements, past or present. `endedAt` is the instant a
 * completed one was completed (#2143), absent while it is open and absent for
 * a completed one the ledger holds no completion for. */
export type EngagementSummary = ClientEngagementSummary;

/**
One Doula on an Engagement.
*/
export type EngagementDoula = ClientEngagementDoula;

/** An Engagement's Contract state, a union a screen narrows on `state` (#2754,
 * #3214): the day it was reached where the record draws one, and
 * `voidedByErasure` on a voided one the Client's erasure voided. */
export type EngagementContract = ClientEngagementContract;

/** One Engagement on the detail read with its standing (#2754). The money
 * fields are absent for a contractor Doula (ADR-0008). */
export type RecordEngagement = ClientRecordEngagement;

/** The days her portal invite reached each stage, each absent until it
 * happened; the object is absent for a Client never invited. */
export type PortalInviteDates = ClientPortalInviteDates;

/** What the Client owes across every Engagement, finished ones included.
 * Absent for a contractor Doula. */
export type OwedTotal = ClientOwedTotal;

/**
Waiting and still-standing refused Engagement Requests (#2754).
*/
export type RecordRequests = ClientRecordRequests;

/**
The request half of an Activity entry.
*/
export type RecordActivityRequest = ClientRecordActivityRequest;

/** One line of a Client's Activity (#2754). `changed` names the facts touched
 * by stable key and `changedQuestions` the Practice's questions by label; the
 * values before and after are never sent. */
export type RecordActivityEntry = ClientRecordActivityEntry;

export type RecordActivityMoved = ClientmovedCounts;

/** One page of the Activity read; the cursor convention of docs/api-design.md
 * section 4. */
export type RecordActivityPage = ClientRecordActivityPage;

/**
One fact of the record a merge leaves.
*/
export type MergeFact = ClientMergeFact;

/**
One Practice question on the record a merge leaves.
*/
export type MergeQuestion = ClientMergeQuestion;

/**
What a merge would do, read without doing it (#2754).
*/
export type MergePreview = ClientMergePreview;

/** One engagement_requests row. `decidedBy`/`decidedByName` are absent while
 * the Request is pending. */
export type EngagementRequestSummary = ClientRequestSummary;

/** One record absorbed into this Client, and the plaintext audit of the act
 * that absorbed it (#813). `mergedAt` and `mergedByName` are columns rather
 * than a sealed diff precisely so they still answer "how did this record come
 * to be?" after an erasure has shredded both Clients' keys. */
export type MergedRecord = ClientMergedRecord;

/**
The writes the reader may make on a Client record.
*/
export type ClientCan = ClientRecordCan;

/** What the detail read answers, narrowed on `standing`. A merged record
 * (ADR-0017's amendment, #814) sends only `{id, standing, mergedInto}`, so a
 * reader redirects to the survivor rather than rendering anything here. */
export type ClientDetailRead = ClientDetailResponse;

/**
A Client's full detail: the record of a live or an erased Client.
*/
export type ClientDetail = Extract<ClientDetailRead, { standing: 'live' | 'erased' }>;

/**
A merged record's answer: the survivor to go to.
*/
export type MergedClientDetail = Extract<ClientDetailRead, { mergedInto: string }>;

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
export async function loadClientDetail(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ClientDetailRead> {
	const response = await fetcher(...routeRequest(DETAIL, { practiceId, clientId }));
	if (!response.ok) {
		throw new ClientReadError(await apiErrorMessage(response), response.status);
	}
	return readRoute(DETAIL, response);
}

/**
The survivor's id when the read is a merged record's, which has no record to draw.
*/
export function survivorOf(read: ClientDetailRead | undefined): string | undefined {
	return read?.standing === 'merged' || read?.standing === 'merged_then_erased' ? read.mergedInto : undefined;
}

/**
The detail read narrowed to a record to draw: undefined for a merged one.
*/
export function recordOf(read: ClientDetailRead | undefined): ClientDetail | undefined {
	return read?.standing === 'live' || read?.standing === 'erased' ? read : undefined;
}

/**
A record that was joined to another: the read is refused as not there, and says where the survivor is.
*/
export class MergedClientError extends ClientReadError {
	readonly survivorId: string;

	constructor(survivorId: string) {
		super('This record was joined to another.', 404);
		this.survivorId = survivorId;
	}
}

/** Loads one Client's record for a screen that has nothing to draw for a merged
 * one: that read is refused with the survivor to go to (`MergedClientError`). */
export async function loadClientRecord(fetcher: Fetcher, practiceId: string, clientId: string): Promise<ClientDetail> {
	const read = await loadClientDetail(fetcher, practiceId, clientId);
	if (read.standing === 'merged' || read.standing === 'merged_then_erased') {
		throw new MergedClientError(read.mergedInto);
	}
	return read;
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
	const response = await fetcher(
		routePath(ACTIVITY, { practiceId, clientId }, cursor ? new URLSearchParams({ cursor }) : undefined)
	);
	if (!response.ok) {
		throw new ClientReadError(await apiErrorMessage(response), response.status);
	}
	return readRoute(ACTIVITY, response);
}

/** Renders a resolved Practice-defined field's stored value as text, per
 * ADR-0001's field-type palette -- a `section_header` carries no value
 * and is never passed here. Undefined (a blank active field, which the BFF leaves out) reads
 * as an empty string, so the row still renders, blank, per ADR-0017's
 * "every active field appears even when blank". */
export function resolvedFieldValueText(field: ResolvedField): string {
	if (field.value === undefined) {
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
