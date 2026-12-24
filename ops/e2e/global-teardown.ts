import { stopStack } from '../../app/e2e/stack';

export default async function globalTeardown() {
	await stopStack();
}
