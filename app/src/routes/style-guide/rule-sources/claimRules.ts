import type { PayerratesShownRule } from '#lib/bff.generated.js';

export const chargeRule: PayerratesShownRule = {
	id: 'N29',
	label: 'Charge',
	says: "Your Practice's usual charge",
	backing: 'stated',
	sources: [
		{
			title: 'eMedNY, New York State UB-04/837I/837P General Billing Guidelines for Every Professional Provider, version 2026-1',
			url: 'https://www.emedny.org/ProviderManuals/AllProviders/PDFS/General_Billing_Guidelines_with_a_name_that_does_not_break.pdf',
			checkedOn: '2026-12-22'
		}
	],
	answers: []
};

export const regionRule: PayerratesShownRule = {
	id: 'N6',
	label: 'Rate region',
	says: "From the Client's ZIP code",
	backing: 'answered',
	sources: [],
	answers: [
		{
			from: 'New York State Medicaid, Maternal and Child Health Policy Team, by email',
			text: "The Medicaid Member's zip code determines the reimbursement rate for doula services claims.",
			answeredOn: '2026-12-17'
		}
	]
};

export const otherZipsRule: PayerratesShownRule = {
	id: 'N8',
	label: 'Every other ZIP code',
	says: 'Rest of the state',
	backing: 'reading',
	sources: [{ title: 'eMedNY, Doula Services Fee Schedule', url: 'https://www.emedny.org/fee-schedule.xlsx', checkedOn: '2026-12-12' }],
	answers: []
};
