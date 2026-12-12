import '#lib/styles/app.css';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { pageState } from '#testing/routePage.js';
import { toPageState } from '../../../../routeFixture.js';
import { fixture } from './page.fixture.js';

export function installRecordPage(): void {
	if (!customElements.get('center-l')) registerLayoutPrimitives();
	Object.assign(pageState, toPageState(fixture));
}
