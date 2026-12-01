import type { ProviderManifest } from '@rankpulse/provider-core';
import { describe, expect, it } from 'vitest';
import { fetchTimeoutMs } from './fetch-timeout.js';

const manifestWith = (defaultTimeoutMs?: number) =>
	({ http: { defaultTimeoutMs } }) as unknown as ProviderManifest;

describe('fetchTimeoutMs', () => {
	it("uses the provider's own HTTP timeout, so slow providers (Anthropic web search) are not cut at 60 s", () => {
		expect(fetchTimeoutMs(manifestWith(120_000))).toBe(120_000);
	});

	it('defaults to 60 s when the provider declares none', () => {
		expect(fetchTimeoutMs(manifestWith(undefined))).toBe(60_000);
	});
});
