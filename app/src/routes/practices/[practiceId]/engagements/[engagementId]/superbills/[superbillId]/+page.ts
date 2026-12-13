import { error, redirect } from '@sveltejs/kit';
import { apiFetch } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { refuseRead } from '#lib/errorPage.js';
import { staffLoginAfterRefusal } from '#lib/sessionEnded.js';
import { engagementURL, type EngagementSummary } from '#lib/engagementDetail.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, url, fetch }): Promise<EngagementSummary> => {
	const response = await apiFetch(
		engagementURL({ practiceId: params.practiceId, engagementId: params.engagementId }),
		{},
		fetch
	);

	if (response.status === 401) {
		redirect(303, staffLoginAfterRefusal(`${url.pathname}${url.search}`));
	} else if (response.status === 403) {
		await refuseRead(response);
	} else if (!response.ok) {
		error(response.status, await apiErrorMessage(response));
	}

	return response.json();
};
