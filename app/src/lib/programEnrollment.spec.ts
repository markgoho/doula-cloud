import { describe, expect, it, vi } from 'vitest';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import {
	billerRows,
	billerRowsFor,
	cellSummary,
	loadEnrollmentRecord,
	loadGrid,
	addCertification,
	addGroupCertification,
	removeCertification,
	removeGroupCertification,
	saveEnrollment,
	type GridCell
} from './programEnrollment.js';

const ok = (body: unknown) => Response.json(body);

describe('programEnrollment', () => {
	it('reads one doula and the grid from their endpoints', async () => {
		const fetcher = vi.fn().mockResolvedValueOnce(ok({ name: 'A' })).mockResolvedValueOnce(ok({ rows: [] }));

		await loadEnrollmentRecord(fetcher, 'p1', 's1');
		await loadGrid(fetcher, 'p1');

		expect(sentRequests(fetcher).map(([path]) => path)).toEqual([
			'/api/practices/p1/staff/s1/program-enrollments',
			'/api/practices/p1/billing-setup/program-enrollments'
		]);
	});

	it('throws the server message for a refused read', async () => {
		const fetcher = vi.fn().mockResolvedValue(Response.json({ code: 'FORBIDDEN', message: 'No' }, { status: 403 }));

		await expect(loadEnrollmentRecord(fetcher, 'p1', 's1')).rejects.toThrow('No');
	});

	it('puts an enrollment and a certification date', async () => {
		const fetcher = vi.fn().mockResolvedValue(ok({}));

		await saveEnrollment(fetcher, 'p1', 's1', 'medicaid-ny', {
			providerId: 'x',
			status: 'applied',
			effectiveFrom: '',
			revalidationDue: '',
			groupNpi: ''
		});
		await addCertification(fetcher, 'p1', 's1', '2027-01-02');

		expect(fetcher.mock.calls[0]?.[0]).toBe('/api/practices/p1/staff/s1/program-enrollments/medicaid-ny');
		expect(sentRequests(fetcher)[0]?.[1]?.method).toBe('PUT');
		expect(sentJson(sentRequests(fetcher)[1]?.[1])).toEqual({ signedOn: '2027-01-02' });
	});

	it('adds and removes a certification date for a doula and for the group', async () => {
		const fetcher = vi.fn().mockResolvedValue(ok({}));

		await removeCertification(fetcher, 'p1', 's1', '2027-01-02');
		await addGroupCertification(fetcher, 'p1', '2027-01-03');
		await removeGroupCertification(fetcher, 'p1', '2027-01-03');

		expect(sentRequests(fetcher).map(([path, init]) => `${init?.method} ${path}`)).toEqual([
			'DELETE /api/practices/p1/staff/s1/certification-statement/2027-01-02',
			'PUT /api/practices/p1/billing-setup/certification-statement',
			'DELETE /api/practices/p1/billing-setup/certification-statement/2027-01-03'
		]);
		expect(sentJson(sentRequests(fetcher)[1]?.[1])).toEqual({ signedOn: '2027-01-03' });
	});

	it('says a Practice bills as an individual by name, or as a group', () => {
		expect(billerRows({ billsAs: 'individual', npi: '1234567893', name: 'Maya Chen' })).toEqual([
			{ label: 'Bills as', value: 'Individual doula, Maya Chen' },
			{ label: 'Billing NPI', value: '1234567893' }
		]);
		expect(billerRows({ billsAs: 'group', npi: '1234567893', name: '' })[0]?.value).toBe('Group');
	});

	it('says which NPI is missing before the way of billing is known', () => {
		expect(billerRowsFor({ biller: { billsAs: 'unknown', npi: '', name: '' }, name: 'Maya Chen', npi: '' })).toEqual([
			{ label: 'Bills as', value: 'Not known yet' },
			{ label: 'Billing NPI', value: 'Not on file' },
			{ label: 'NPI for Maya Chen', value: 'Not on file' }
		]);
	});

	it('summarizes a cell as ready or by its reasons', () => {
		const ready: GridCell = { payerId: 'a', status: 'active', ready: true, reasons: [] };
		const held: GridCell = {
			payerId: 'a',
			status: 'none',
			ready: false,
			reasons: [
				{ code: 'x', text: 'One' },
				{ code: 'y', text: 'Two' }
			]
		};

		expect(cellSummary(ready)).toBe('Ready to bill');
		expect(cellSummary(held)).toBe('One. Two');
	});
});
