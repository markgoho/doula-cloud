import { hubPage } from '#lib/legislation.js';
import { snapshot } from './data.js';

// Registered only once a snapshot exists, so a build without one lists the
// hub in neither the sitemap nor /resources (#3242).
export default snapshot === undefined ? undefined : hubPage(snapshot);
