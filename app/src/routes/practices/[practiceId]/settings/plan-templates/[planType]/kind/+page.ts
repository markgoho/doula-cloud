import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

/**
 * A new question's kind of answer is chosen in its own drawer now (#3617).
 * The address that asked it first still arrives, at the new question.
 */
export const load: PageLoad = ({ params }) => {
	redirect(
		308,
		resolve('/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]', {
			practiceId: params.practiceId,
			planType: params.planType,
			questionId: 'new'
		})
	);
};
