/**
 * The Client portal's read of her Receipts for insurance (#3394): the
 * Superbills her Practice issued for her Engagement. The server sends only
 * issued ones, so there is no status here to filter on.
 */

import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { fetchBlob } from './blobDownload.js';

export interface ClientSuperbill {
	superbillId: string;
	reference: string;
	issuedAt: string;
	totalCents: number;
	lineCount: number;
}

const superbillsPath = (engagementId: string) => `/api/portal/engagements/${engagementId}/superbills`;

export interface ClientSuperbills {
	items: ClientSuperbill[];
	outOfDate: boolean;
}

export async function loadClientSuperbills(fetcher: Fetcher, engagementId: string): Promise<ClientSuperbills> {
	const response = await fetcher(superbillsPath(engagementId));
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as ClientSuperbills;
}

export const downloadClientSuperbillPdf = (fetcher: Fetcher, engagementId: string, superbillId: string) =>
	fetchBlob(fetcher, `${superbillsPath(engagementId)}/${superbillId}/pdf`);

export const clientSuperbillFilename = (superbill: ClientSuperbill) => `receipt-${superbill.reference}.pdf`;
