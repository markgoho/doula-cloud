/**
 * The Client portal's read of her Receipts for insurance (#3394): the
 * Superbills her Practice issued for her Engagement. The server sends only
 * issued ones, so there is no status here to filter on.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { fetchBlob } from './blobDownload.js';
import { readRoute, routePath } from './bffRoute.js';
import type { SuperbillPortalItem, SuperbillPortalList } from './bff.generated.js';

const LIST = 'GET /api/portal/engagements/{engagementId}/superbills' as const;
const PDF = 'GET /api/portal/engagements/{engagementId}/superbills/{superbillId}/pdf' as const;

export type ClientSuperbill = SuperbillPortalItem;

export type ClientSuperbills = SuperbillPortalList;

export async function loadClientSuperbills(fetcher: Fetcher, engagementId: string): Promise<ClientSuperbills> {
	const response = await fetcher(routePath(LIST, { engagementId }));
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return readRoute(LIST, response);
}

export const downloadClientSuperbillPdf = (fetcher: Fetcher, engagementId: string, superbillId: string) =>
	fetchBlob(fetcher, routePath(PDF, { engagementId, superbillId }));

export const clientSuperbillFilename = (superbill: ClientSuperbill) => `receipt-${superbill.reference}.pdf`;
