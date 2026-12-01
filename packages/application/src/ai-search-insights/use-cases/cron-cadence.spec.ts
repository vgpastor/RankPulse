import { describe, expect, it } from 'vitest';
import { maxHoursBetweenRuns } from './cron-cadence.js';

describe('maxHoursBetweenRuns', () => {
	it.each([
		['0 7 * * *', 24],
		['*/30 * * * *', 24],
		['0 7 * * 1,4', 96],
		['0 7 * * 1-5', 72],
		['0 7 * * 0', 168],
		['0 7 * * 7', 168],
		['0 7 1 * *', 744],
		['0 7 * * MON', 168],
	])('%s → %ih', (cron, hours) => {
		expect(maxHoursBetweenRuns(cron)).toBe(hours);
	});
});
