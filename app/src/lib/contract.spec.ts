import { SERVICE_PROBLEM } from './formErrors.js';
import { defined } from '#testing/defined.js';
import { describe, expect, it, vi } from 'vitest';
import {
	contractStepper,
	createContract,
	declineContractVoidRequest,
	downloadClientSignedContractPdf,
	downloadSignedContractPdf,
	editableMergeFields,
	editableValues,
	fillProse,
	loadClientContract,
	loadContract,
	contractStatusWord,
	daysWaitingWords,
	loadPracticeContracts,
	loadPracticeVoidRequests,
	mergeFieldLabel,
	missingMergeFieldKeys,
	requestContractVoid,
	saveContractValues,
	openContract,
	remindContract,
	takeBackContract,
	reminderDeliveryWords,
	sendContract,
	signContract,
	signedContractFilename,
	signedPdfDownloadedWords,
	voidContract,
	daysAgoWords,
	isVoidRequestReasonTooLong,
	VOID_REQUEST_REASON_LIMIT
} from './contract.js';
import { EVERY_DOULA } from './doulaNarrowing.js';
import { jsonResponse } from './testResponse.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';

function blobResponse(): Response {
	return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { status: 200 });
}

describe('loadContract', () => {
	it('fetches the practice+engagement contract path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'draft',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: {}
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await loadContract(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract');
		expect(result).toEqual(contract);
	});

	it('returns undefined on a 404 (no contract created yet)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not found', 404));

		const result = await loadContract(fetcher, 'practice-1', 'eng-1');

		expect(result).toBeUndefined();
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('server error', 500));

		await expect(loadContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow(SERVICE_PROBLEM);
	});
});

describe('createContract', () => {
	it('POSTs to the practice+engagement contract path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'draft',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: {}
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract, 201));

		const result = await createContract(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract', {
			method: 'POST'
		});
		expect(result).toEqual(contract);
	});

	it('POSTs how the care is sold where it is given', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}, 201));

		await createContract(fetcher, 'practice-1', 'eng-1', { soldBy: 'hour', minutes: 1440 });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ terms: { soldBy: 'hour', minutes: 1440 } })
		});
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('This Practice has no Contract terms yet', 404));

		await expect(createContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow(
			'This Practice has no Contract terms yet'
		);
	});
});

describe('saveContractValues', () => {
	it('PUTs the full values map as JSON to the practice+engagement contract path', async () => {
		const values = { client_name: 'Jamie', price: '$1,200' };
		const contract = { engagementId: 'eng-1', status: 'draft', prose: '', mergeFields: [], values };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await saveContractValues(fetcher, 'practice-1', 'eng-1', { values, revision: '7' });

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ values, revision: '7' })
		});
		expect(result).toEqual(contract);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('contract is no longer a draft', 409));

		await expect(saveContractValues(fetcher, 'practice-1', 'eng-1', { values: {} })).rejects.toThrow(
			'contract is no longer a draft'
		);
	});
});

describe('sendContract', () => {
	it('POSTs to the practice+engagement contract send path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'sent',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' }
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await sendContract(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/send', {
			method: 'POST'
		});
		expect(result).toEqual(contract);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('contract is not a draft', 409));

		await expect(sendContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('contract is not a draft');
	});
});

describe('remindContract', () => {
	it('POSTs to the contract remind path and returns the decoded contract', async () => {
		const contract = { engagementId: 'eng-1', status: 'sent', prose: '', mergeFields: [], values: {} };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await remindContract(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/remind', {
			method: 'POST'
		});
		expect(result).toEqual(contract);
	});

	it('throws with the refusal on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('This Client was already emailed about a Contract today.', 409));

		await expect(remindContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow(
			'This Client was already emailed about a Contract today.'
		);
	});
});

describe('takeBackContract', () => {
	it('POSTs to the take-back path and returns the draft', async () => {
		const contract = { engagementId: 'eng-1', status: 'draft', prose: '', mergeFields: [], values: {} };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		await expect(takeBackContract(fetcher, 'practice-1', 'eng-1')).resolves.toEqual(contract);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/take-back', { method: 'POST' });
	});

	it('throws with the refusal on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse("This Contract is signed, so you can't take it back.", 409));

		await expect(takeBackContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow("This Contract is signed, so you can't take it back.");
	});
});

describe('reminderDeliveryWords', () => {
	it('says what became of the mail, and nothing once it was sent', () => {
		expect(reminderDeliveryWords('queued')).toBe('on its way');
		expect(reminderDeliveryWords('not_delivered')).toBe("didn't arrive");
		expect(reminderDeliveryWords('sent')).toBe('');
	});
});

describe('voidContract', () => {
	it('POSTs to the practice+engagement contract void path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'voided',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' }
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await voidContract(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/void', {
			method: 'POST'
		});
		expect(result).toEqual(contract);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('contract is not signed', 409));

		await expect(voidContract(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('contract is not signed');
	});

	it('names the Invoices to void with it, and throws the ones that changed', async () => {
		const conflict = { changed: [{ id: 'invoice-1' }], openInvoices: [] };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ code: 'INVOICES_CHANGED', message: 'changed', conflict }, 409));

		await expect(voidContract(fetcher, 'practice-1', 'eng-1', ['invoice-1'])).rejects.toMatchObject({
			message: 'changed',
			code: 'INVOICES_CHANGED',
			status: 409,
			conflict
		});
		expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/contract/void'), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ invoiceIds: ['invoice-1'] })
		});
	});
});

describe('requestContractVoid', () => {
	it('POSTs the reason to the void-request path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'signed',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' },
			voidRequests: [
				{
					id: 'request-1',
					requestedBy: 'staff-1',
					requestedByName: 'Jamie Doula',
					reason: 'the client rescheduled',
					status: 'open',
					createdAt: '2026-01-01T00:00:00Z'
				}
			]
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract, 201));

		const result = await requestContractVoid(fetcher, 'practice-1', 'eng-1', 'the client rescheduled');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/void-request', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason: 'the client rescheduled' })
		});
		expect(result).toEqual(contract);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('a void may only be requested for a signed contract: it is draft', 409));

		await expect(requestContractVoid(fetcher, 'practice-1', 'eng-1', 'asking')).rejects.toThrow(
			'a void may only be requested for a signed contract: it is draft'
		);
	});
});

describe('declineContractVoidRequest', () => {
	it('POSTs the reason to the decline path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'signed',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' },
			voidRequests: [
				{
					id: 'request-1',
					requestedBy: 'staff-1',
					requestedByName: 'Jamie Doula',
					reason: 'the client rescheduled',
					status: 'declined',
					declineReason: 'not yet',
					createdAt: '2026-01-01T00:00:00Z'
				}
			]
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await declineContractVoidRequest(fetcher, 'practice-1', 'eng-1', 'request-1', 'not yet');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/eng-1/contract/void-request/request-1/decline',
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ reason: 'not yet' })
			}
		);
		expect(result).toEqual(contract);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse("There's no open request to void this Contract", 404));

		await expect(
			declineContractVoidRequest(fetcher, 'practice-1', 'eng-1', 'request-1', 'not yet')
		).rejects.toThrow("There's no open request to void this Contract");
	});
});

describe('loadClientContract', () => {
	it('fetches the portal engagement contract path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'sent',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' }
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await loadClientContract(fetcher, 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/contract');
		expect(result).toEqual(contract);
	});

	it('returns null on a 404 (no Contract sent yet, or still a Draft)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not found', 404));

		const result = await loadClientContract(fetcher, 'eng-1');

		expect(result).toBeNull();
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('server error', 500));

		await expect(loadClientContract(fetcher, 'eng-1')).rejects.toThrow(SERVICE_PROBLEM);
	});
});

describe('downloadClientSignedContractPdf', () => {
	it('fetches the portal engagement contract pdf path and returns a Blob', async () => {
		const fetcher = vi.fn().mockResolvedValue(blobResponse());

		const blob = await downloadClientSignedContractPdf(fetcher, 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/contract/pdf');
		expect(blob).toBeInstanceOf(Blob);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('No Contract for this care has been signed', 404));

		await expect(downloadClientSignedContractPdf(fetcher, 'eng-1')).rejects.toThrow(
			'No Contract for this care has been signed'
		);
	});
});

describe('downloadSignedContractPdf', () => {
	it('fetches the practice+engagement contract pdf path and returns a Blob', async () => {
		const fetcher = vi.fn().mockResolvedValue(blobResponse());

		const blob = await downloadSignedContractPdf(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/pdf');
		expect(blob).toBeInstanceOf(Blob);
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse("The signed copy can't be found", 404));

		await expect(downloadSignedContractPdf(fetcher, 'practice-1', 'eng-1')).rejects.toThrow(
			"The signed copy can't be found"
		);
	});
});

describe('openContract', () => {
	it('POSTs to the portal engagement open path', async () => {
		const fetcher = vi.fn().mockResolvedValue({ ok: true });

		await openContract(fetcher, 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/contract/open', { method: 'POST' });
	});

	it('throws the response message on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ error: 'Contract is signed' }, 409));

		await expect(openContract(fetcher, 'eng-1')).rejects.toThrow('Contract is signed');
	});
});

describe('signContract', () => {
	it('POSTs the typed name and attestation to the portal engagement sign path and returns the decoded contract', async () => {
		const contract = {
			engagementId: 'eng-1',
			status: 'signed',
			prose: 'Agreement for {{client_name}}.',
			mergeFields: ['client_name'],
			values: { client_name: 'Jamie' }
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(contract));

		const result = await signContract(fetcher, 'eng-1', { id: 'con-1', version: 3 }, 'Jamie Doe', true);

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/contract/sign', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ fullLegalName: 'Jamie Doe', attestation: true, contractId: 'con-1', version: 3 })
		});
		expect(result).toEqual({ hasChanged: false, contract });
	});

	it('says the service has a problem on a server failure', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('contract is not awaiting signature', 409));

		await expect(signContract(fetcher, 'eng-1', { id: 'con-1', version: 3 }, 'Jamie Doe', true)).rejects.toThrow(
			'contract is not awaiting signature'
		);
	});

	it('hands back the Contract to read again when it changed (#4240)', async () => {
		const current = { id: 'con-1', version: 4, status: 'sent' };
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse({ code: 'CONTRACT_CHANGED', message: 'changed', conflict: current }, 409));

		await expect(signContract(fetcher, 'eng-1', { id: 'con-1', version: 3 }, 'Jamie Doe', true)).resolves.toEqual({
			hasChanged: true,
			contract: current
		});
	});
});

describe('signedContractFilename', () => {
	it.each([
		['Quinn Grier', 'signed-contract-quinn-grier.pdf'],
		['Zoë  O’Brien-Núñez', 'signed-contract-zoe-o-brien-nunez.pdf'],
		['  ', 'signed-contract.pdf']
	])('names %j as %s', (name, filename) => {
		expect(signedContractFilename(name)).toBe(filename);
	});
});

describe('signedPdfDownloadedWords', () => {
	it('names the Client', () => {
		expect(signedPdfDownloadedWords('Quinn Grier')).toBe('Downloaded the Signed PDF for Quinn Grier.');
	});
});

describe('fillProse', () => {
	it('substitutes every merge field placeholder with its filled value', () => {
		const result = fillProse('Agreement for {{client_name}} at {{price}}.', {
			client_name: 'Jamie',
			price: '$1,200'
		});
		expect(result).toBe('Agreement for Jamie at $1,200.');
	});

	it('leaves an unfilled placeholder blank', () => {
		const result = fillProse('Agreement for {{client_name}}.', {});
		expect(result).toBe('Agreement for .');
	});

	it('substitutes every occurrence of a repeated placeholder', () => {
		const result = fillProse('{{client_name}}, meet {{client_name}}.', { client_name: 'Jamie' });
		expect(result).toBe('Jamie, meet Jamie.');
	});

	it('leaves prose with no placeholders unchanged', () => {
		const result = fillProse('Plain prose, no merge fields.', {});
		expect(result).toBe('Plain prose, no merge fields.');
	});

	// #2222: the same values and the same strings as the BFF's
	// TestFillProse_PrintsADateFieldAsACalendarDay, so the Staff preview,
	// the portal page and the signed PDF agree.
	it('prints a date field as a calendar day', () => {
		const result = fillProse('Dates of care: {{engagement_start_date}} through {{engagement_end_date}}', {
			engagement_start_date: '2026-10-27',
			engagement_end_date: '2027-04-05'
		});
		expect(result).toBe('Dates of care: Oct 27, 2026 through Apr 5, 2027');
	});

	it('passes a date field through as typed when it is not a real day', () => {
		expect(fillProse('From {{engagement_start_date}}', { engagement_start_date: 'next spring' })).toBe(
			'From next spring'
		);
		expect(fillProse('From {{engagement_start_date}}', { engagement_start_date: '2026-02-30' })).toBe(
			'From 2026-02-30'
		);
	});

	it('leaves a field that is not a date untouched', () => {
		expect(fillProse('Scope: {{scope_of_service}}', { scope_of_service: '2026-10-27' })).toBe('Scope: 2026-10-27');
	});
});

describe('missingMergeFieldKeys', () => {
	it('returns an empty array when every merge field has a value', () => {
		const result = missingMergeFieldKeys(['client_name', 'price'], { client_name: 'Jamie', price: '$1,200' });
		expect(result).toEqual([]);
	});

	it('names a key with no entry at all in values', () => {
		const result = missingMergeFieldKeys(['client_name', 'price'], { client_name: 'Jamie' });
		expect(result).toEqual(['price']);
	});

	it('names a key mapped to an empty string', () => {
		const result = missingMergeFieldKeys(['client_name'], { client_name: '' });
		expect(result).toEqual(['client_name']);
	});

	it('names a key mapped to a whitespace-only string', () => {
		const result = missingMergeFieldKeys(['client_name'], { client_name: ' '.repeat(3) });
		expect(result).toEqual(['client_name']);
	});

	it('names every missing key, not only the first', () => {
		const result = missingMergeFieldKeys(['practice_name', 'client_name', 'price'], { client_name: 'Jamie' });
		expect(result).toEqual(['practice_name', 'price']);
	});
});

describe('editableMergeFields', () => {
	it('removes the reserved price key', () => {
		expect(editableMergeFields(['client_name', 'price', 'scope_of_service'])).toEqual([
			'client_name',
			'scope_of_service'
		]);
	});

	it('returns every key unchanged when price is absent', () => {
		expect(editableMergeFields(['client_name', 'scope_of_service'])).toEqual(['client_name', 'scope_of_service']);
	});

	it('returns an empty array unchanged', () => {
		expect(editableMergeFields([])).toEqual([]);
	});
});

describe('editableValues', () => {
	it('removes the reserved price key', () => {
		expect(editableValues({ client_name: 'Jamie', price: '$150.00' })).toEqual({ client_name: 'Jamie' });
	});

	it('returns every entry unchanged when price is absent', () => {
		expect(editableValues({ client_name: 'Jamie' })).toEqual({ client_name: 'Jamie' });
	});

	it('returns an empty object unchanged', () => {
		expect(editableValues({})).toEqual({});
	});
});

describe('mergeFieldLabel', () => {
	it('returns the friendly label for a known merge field key', () => {
		expect(mergeFieldLabel('client_name')).toBe('Client name');
		expect(mergeFieldLabel('scope_of_service')).toBe('Scope of service');
	});

	it('falls back to the raw key for an unknown merge field', () => {
		expect(mergeFieldLabel('some_ad_hoc_token')).toBe('some_ad_hoc_token');
	});
});

async function read(query: Parameters<typeof loadPracticeContracts>[2]) {
	const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [], hasMore: false, total: 0 }));
	await loadPracticeContracts(fetcher, 'practice-1', query);
	return fetcher;
}

describe('the Contracts list address', () => {
	it('is the bare list for the default view', async () => {
		expect(await read({ view: 'not-signed', order: '', isMine: false, doula: '' })).toHaveBeenCalledWith(
			'/api/practices/practice-1/contracts'
		);
	});

	it('carries the view, order and narrowing', async () => {
		expect(await read({ view: 'signed', order: 'client', isMine: true, doula: 'staff-1' })).toHaveBeenCalledWith(
			'/api/practices/practice-1/contracts?view=signed&order=client&mine=true&doula=staff-1'
		);
	});
});

function postedToList(fetcher: Parameters<typeof sentRequests>[0]): unknown {
	const [path, init] = defined(sentRequests(fetcher)[0]);
	expect(path).toBe('/api/practices/practice-1/contracts/list');
	expect(init?.method).toBe('POST');
	return sentJson(init);
}

describe('loadPracticeContracts', () => {
	const query = { view: 'sent', order: '', isMine: false, doula: '' } as const;

	it('reads a page by GET and returns it', async () => {
		const page = { items: [], hasMore: false, total: 0 };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(page));

		await expect(loadPracticeContracts(fetcher, 'practice-1', query)).resolves.toEqual(page);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/contracts?view=sent');
	});

	it('sends a cursor in a POST body, never in the address (#4011)', async () => {
		const page = { items: [], hasMore: false, total: 0 };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(page));

		await expect(loadPracticeContracts(fetcher, 'practice-1', { ...query, order: 'client', doula: 'staff-1' }, 'c1')).resolves.toEqual(page);

		expect(postedToList(fetcher)).toEqual({ view: 'sent', order: 'client', doula: 'staff-1', mine: false, search: '', cursor: 'c1' });
	});

	it('sends a search in a POST body, never in the address', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false, total: 0 }));

		await loadPracticeContracts(fetcher, 'practice-1', { ...query, view: 'not-signed', search: 'quinn', isMine: true });

		expect(postedToList(fetcher)).toEqual({ view: '', order: '', doula: '', mine: true, search: 'quinn', cursor: '' });
	});

	it('carries the cursor of a searched page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false, total: 0 }));

		await loadPracticeContracts(fetcher, 'practice-1', { ...query, search: 'q' }, 'next');

		expect(sentJson(sentRequests(fetcher)[0]?.[1])).toMatchObject({ view: 'sent', cursor: 'next' });
	});

	it('throws with the response text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not permitted', 403));

		await expect(loadPracticeContracts(fetcher, 'practice-1', query)).rejects.toThrow('not permitted');
	});
});

describe('the void requests read', () => {
	it('addresses the queue, with a cursor when given', async () => {
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [], hasMore: false, total: 0 }));
		await loadPracticeVoidRequests(fetcher, 'practice-1', EVERY_DOULA);
		await loadPracticeVoidRequests(fetcher, 'practice-1', EVERY_DOULA, 'a+b');
		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/contracts/void-requests');
		expect(fetcher).toHaveBeenNthCalledWith(2, '/api/practices/practice-1/contracts/void-requests?cursor=a%2Bb');
	});

	it('carries the narrowing, beside a cursor too (#4231)', async () => {
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [], hasMore: false, total: 0 }));
		await loadPracticeVoidRequests(fetcher, 'practice-1', { isMine: true, doula: '' });
		await loadPracticeVoidRequests(fetcher, 'practice-1', { isMine: false, doula: 'staff-2' }, 'c1');
		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/contracts/void-requests?mine=true');
		expect(fetcher).toHaveBeenNthCalledWith(2, '/api/practices/practice-1/contracts/void-requests?doula=staff-2&cursor=c1');
	});

	it('returns the page', async () => {
		const page = { items: [], hasMore: false, total: 0 };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(page));

		await expect(loadPracticeVoidRequests(fetcher, 'practice-1', EVERY_DOULA, 'c1')).resolves.toEqual(page);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/contracts/void-requests?cursor=c1');
	});

	it('throws with the response text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not permitted', 403));

		await expect(loadPracticeVoidRequests(fetcher, 'practice-1', EVERY_DOULA)).rejects.toThrow('not permitted');
	});

	it('says when each was asked', () => {
		expect(daysAgoWords(11)).toBe('11\u{A0}days\u{A0}ago');
		expect(daysAgoWords(1)).toBe('1\u{A0}day\u{A0}ago');
		expect(daysAgoWords(0)).toBe('today');
	});
});

describe('contract words', () => {
	it('says each state and a wait', () => {
		expect(contractStatusWord('draft')).toBe('Draft');
		expect(contractStatusWord('voided')).toBe('Voided');
		expect(daysWaitingWords(12)).toBe('12 days');
		expect(daysWaitingWords(1)).toBe('1 day');
	});
});

describe('who took a Contract\u{2019}s step', () => {
	it.each([
		[{ status: 'draft', madeByName: 'Dee Whitlock' }, 'Made', 'Dee Whitlock'],
		[{ status: 'sent', sentByName: 'Dee Whitlock' }, 'Sent', 'Dee Whitlock'],
		[{ status: 'signed', sentByName: 'Dee Whitlock' }, 'Sent', 'Dee Whitlock'],
		[{ status: 'voided', sentByName: 'Dee Whitlock', voidedByName: 'Renata Alvarez' }, 'Voided', 'Renata Alvarez']
	] as const)('names %j', (contract, verb, name) => {
		expect(contractStepper(contract)).toEqual({ verb, name });
	});

	it('names no one where the row holds no name for its step', () => {
		expect(contractStepper({ status: 'draft' })).toBeUndefined();
	});
});

describe('isVoidRequestReasonTooLong', () => {
	it('counts characters, not bytes, after trimming', () => {
		expect(isVoidRequestReasonTooLong('\u{E9}'.repeat(VOID_REQUEST_REASON_LIMIT))).toBe(false);
		expect(isVoidRequestReasonTooLong(` ${'a'.repeat(VOID_REQUEST_REASON_LIMIT)} `)).toBe(false);
		expect(isVoidRequestReasonTooLong('a'.repeat(VOID_REQUEST_REASON_LIMIT + 1))).toBe(true);
	});
});

describe('the Contracts list narrowed to a period (#2954)', () => {
	const october = { from: '2026-10-01', to: '2026-10-31' };

	it('asks the BFF for the two days, by GET and by POST', async () => {
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [], hasMore: false, total: 0 }));
		await loadPracticeContracts(fetcher, 'p1', { view: 'sent', order: '', isMine: false, doula: '', days: october });
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p1/contracts?view=sent&sentFrom=2026-10-01&sentTo=2026-10-31');
		await loadPracticeContracts(fetcher, 'p1', { view: 'sent', order: '', isMine: false, doula: '', search: 'q', days: october });
		expect(sentJson(sentRequests(fetcher)[1]?.[1])).toMatchObject({ sentFrom: '2026-10-01', sentTo: '2026-10-31' });
	});
});
