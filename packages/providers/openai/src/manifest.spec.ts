import { describe, expect, it } from 'vitest';
import { openaiProviderManifest } from './manifest.js';

describe('openaiProviderManifest.http', () => {
	it('waits long enough for a web-search answer (production tail ~55 s, past 60 s now and then)', () => {
		expect(openaiProviderManifest.http.defaultTimeoutMs).toBeGreaterThanOrEqual(120_000);
	});
});
