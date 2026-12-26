export interface ExportedKind {
	name: string;
	files: readonly string[];
	/**
	Kept only by a Practice that has Medicaid billing on.
	*/
	isMedicaidBilling?: true;
}

export interface ExportedGroup {
	label: string;
	kinds: readonly ExportedKind[];
}

const PLAN_FILES = ['plan_instance.csv', 'plan_template.csv'];

/**
 * What "Download your data" says the file carries (#3752): every kind of
 * record, each with the files of the archive that hold it.
 * `practiceExportContents.usage.spec.ts` holds this to the entities
 * `api/internal/export/entities.go` writes.
 */
export const EXPORTED_GROUPS: readonly ExportedGroup[] = [
	{
		label: 'Clients',
		kinds: [
			{ name: 'Contact details', files: ['client.csv'] },
			{ name: 'Practice questions and answers', files: ['client_field_template.csv', 'client.csv'] },
			{ name: 'Consultation requests', files: ['consultation_request.csv'] },
			{ name: 'Notes', files: ['client_note.csv'] },
			{ name: 'Telehealth consent', files: ['telehealth_consent.csv'] },
			{ name: 'Written recommendations', files: ['written_recommendation.csv'] },
			{ name: 'Notification settings', files: ['notification_preference.csv'] },
			{ name: 'Support people', files: ['support_person.csv'] }
		]
	},
	{
		label: 'Care',
		kinds: [
			{ name: 'Engagements', files: ['engagement.csv'] },
			{ name: 'How care ended', files: ['engagement.csv'] },
			{ name: 'Engagement requests', files: ['engagement_request.csv'] },
			{ name: 'Visits and visit notes', files: ['visit.csv'] },
			{ name: 'Handoff notes', files: ['handoff_note.csv'] },
			{ name: 'Visit requests', files: ['visit_request.csv'] },
			{ name: 'On-call days', files: ['on_call_stretch.csv'] },
			{ name: "Times a Doula can't be reached", files: ['coverage_gap.csv'] },
			{ name: 'Lists for the next Visit', files: ['visit_list_item.csv'] },
			{ name: 'Birth Plans', files: PLAN_FILES },
			{ name: 'Care Plans', files: PLAN_FILES },
			{ name: 'Messages and the files sent with them', files: ['message.csv'] }
		]
	},
	{
		label: 'Getting paid',
		kinds: [
			{ name: 'Contracts', files: ['contract.csv', 'contract_template.csv'] },
			{ name: 'Signed Contract PDFs', files: ['contract.csv', 'contract_added_hours.csv'] },
			{ name: 'Hours added to Contracts', files: ['contract_added_hours.csv'] },
			{ name: 'Void requests', files: ['contract_void_request.csv'] },
			{ name: 'Invoices', files: ['invoice.csv'] },
			{ name: 'Visits and hours an Invoice covers', files: ['invoice_visit_hours.csv'] },
			{ name: 'Reminders set for Invoices', files: ['invoice_reminder.csv'] },
			{ name: 'Payments', files: ['payment.csv'] }
		]
	},
	{
		label: 'Insurance',
		kinds: [
			{ name: 'Superbills', files: ['superbill.csv', 'superbill_line.csv', 'superbill_payment.csv'] },
			{ name: 'Payers', files: ['payer_period.csv'] },
			{ name: 'Eligibility checks', files: ['eligibility_check.csv'], isMedicaidBilling: true },
			{ name: 'Payer enrollments and tasks', files: ['payer_enrollment.csv', 'payer_enrollment_task.csv'], isMedicaidBilling: true },
			{ name: 'NPI checks', files: ['npi_registry_check.csv'], isMedicaidBilling: true },
			{
				name: 'Claims',
				files: ['claim.csv', 'claim_version.csv', 'claim_line.csv', 'claim_visit.csv', 'claim_submission.csv', 'claim_paper_filing.csv'],
				isMedicaidBilling: true
			},
			{
				name: 'Payer answers',
				files: ['claim_acknowledgment.csv', 'claim_status_check.csv', 'claim_payer_answer.csv', 'claim_review_step.csv', 'claim_file.csv'],
				isMedicaidBilling: true
			},
			{ name: 'Claim records kept after an erasure', files: ['held_claim_record.csv'], isMedicaidBilling: true },
			{ name: 'Claim charges', files: ['claim_charge.csv'], isMedicaidBilling: true },
			{ name: 'Claim payments', files: ['claim_payment.csv', 'claim_payment_line.csv'], isMedicaidBilling: true }
		]
	},
	{
		label: 'Staff',
		kinds: [
			{ name: 'Names and roles', files: ['staff.csv'] },
			{ name: 'NPI numbers and certifications', files: ['staff.csv'] },
			{ name: 'Phone numbers', files: ['staff.csv'] },
			{ name: 'Work state changes', files: ['staff_work_state_event.csv'] },
			{ name: 'Profile pictures', files: ['staff.csv'] },
			{ name: 'Invitations', files: ['staff_invitation.csv'] },
			{ name: 'Program enrollments', files: ['program_enrollment.csv'], isMedicaidBilling: true },
			{ name: 'Certification Statements', files: ['certification_statement.csv'], isMedicaidBilling: true },
			{ name: 'Offers', files: ['engagement_offer.csv', 'family_pick.csv'] },
			{ name: 'Doulas on each Engagement', files: ['engagement_attachment.csv'] },
			{ name: "“I can't do this one”", files: ['cant_do_request.csv'] },
			{ name: 'Fee payments', files: ['doula_fee_payment.csv'] }
		]
	},
	{
		label: 'Practice',
		kinds: [
			{ name: 'Practice details', files: ['practice.csv'] },
			{ name: 'Rates', files: ['practice_rate.csv', 'practice_postpartum_hours.csv'] },
			{ name: 'Payment terms', files: ['practice.csv'] },
			{ name: 'On-call rule', files: ['practice.csv', 'engagement.csv'] },
			{ name: 'Website', files: ['practice_website.csv', 'practice_website_event.csv'] },
			{ name: 'Request link', files: ['practice.csv'] },
			{ name: 'Billing details', files: ['practice.csv'] },
			{ name: 'Blocked email addresses', files: ['email_suppression.csv'] },
			{ name: 'Credits', files: ['credit_ledger.csv', 'credit_disputes.csv'] },
			{ name: 'Activity', files: ['activity.csv'] },
			{ name: 'Who read private details', files: ['sealed_read.csv'] }
		]
	}
];

/**
What the file carries for this Practice: with Medicaid billing off, it has no
Claims, enrollments or checks for them to name.
*/
export function exportedGroups(isBillingOn: boolean): ExportedGroup[] {
	return EXPORTED_GROUPS.map(({ label, kinds }) => ({ label, kinds: kinds.filter((kind) => isBillingOn || !kind.isMedicaidBilling) }));
}
