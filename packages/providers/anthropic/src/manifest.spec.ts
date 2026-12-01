import { ProviderApiError } from '@rankpulse/provider-core';
import { describe, expect, it } from 'vitest';
import { anthropicProviderManifest } from './manifest.js';

const isQuotaExhausted = (error: unknown) => anthropicProviderManifest.isQuotaExhausted?.(error) ?? false;

describe('anthropicProviderManifest.http', () => {
	it('waits long enough for a web-search answer (production median ~40 s, tail past 60 s)', () => {
		expect(anthropicProviderManifest.http.defaultTimeoutMs).toBeGreaterThanOrEqual(120_000);
	});
});

describe('anthropicProviderManifest.isQuotaExhausted', () => {
	it('treats an empty credit balance as quota exhaustion even though Anthropic answers 400', () => {
		// Verbatim body from production runs, Sep 2026.
		const body =
			'{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."}}';
		expect(
			isQuotaExhausted(new ProviderApiError('anthropic', 400, body, 'anthropic POST /messages → 400')),
		).toBe(true);
	});

	it.each([402, 429])('treats HTTP %i as quota exhaustion', (status) => {
		expect(isQuotaExhausted(new ProviderApiError('anthropic', status, '', 'x'))).toBe(true);
	});

	it('does not pause on other bad requests', () => {
		const body =
			'{"type":"error","error":{"type":"invalid_request_error","message":"max_tokens: field required"}}';
		expect(isQuotaExhausted(new ProviderApiError('anthropic', 400, body, 'x'))).toBe(false);
	});
});
