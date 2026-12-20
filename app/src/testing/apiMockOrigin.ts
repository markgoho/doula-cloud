export * from './apiMock.js';

/**
`apiMock.js` for a spec that reads the URL a link or a request is built from: `vi.mock('#lib/api.js', () => import('#testing/apiMockOrigin.js'))`.
*/
export const apiBaseURL = () => 'https://api.example.test';
