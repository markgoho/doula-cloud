import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/client-fields',
	shots: [
		{
			name: 'questions',
			reader: 'run-a-team',
			path: 'settings/client-fields',
			crop: { to: [{ role: 'heading', name: 'Practice questions' }, { role: 'link', name: 'Who will be at the birth', isPartial: true }] }
		},
		{
			name: 'add-a-question',
			reader: 'run-a-team',
			path: 'settings/client-fields',
			steps: [
				{ press: { role: 'link', name: 'Add a question' } },
				{ fill: { label: 'Question' }, with: 'How did you find this Practice?' },
				{ choose: 'Choose one', from: { role: 'group', name: 'Kind of answer' } }
			],
			crop: { to: [{ role: 'heading', name: 'Add a question' }, { role: 'button', name: 'Save question' }] }
		}
	]
} satisfies ShotList;
