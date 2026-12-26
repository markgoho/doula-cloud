import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/mfa',
	shots: [
		{
			name: 'two-factor-work-alone',
			reader: 'work-alone',
			signIn: { practice: 'two-factor-owner' },
			path: 'settings/mfa',
			crop: { to: [{ role: 'heading', name: 'Two-factor authentication for all Staff' }, { role: 'button', name: 'Require it for all Staff' }] }
		},
		{
			name: 'two-factor-run-a-team',
			reader: 'run-a-team',
			path: 'settings/mfa',
			crop: { to: [{ role: 'heading', name: 'Two-factor authentication for all Staff' }, { css: '.setting .info' }] }
		}
	]
} satisfies ShotList;
