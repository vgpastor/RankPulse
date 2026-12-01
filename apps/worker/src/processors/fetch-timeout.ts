import type { ProviderManifest } from '@rankpulse/provider-core';

/**
 * Hard cap for one provider fetch, so a hung upstream can't hold a BullMQ
 * concurrency slot forever. It follows the provider's own HTTP timeout —
 * a fixed 60 s here used to override a longer manifest timeout and abort
 * ~8% of Anthropic web-search runs (#229).
 */
export const fetchTimeoutMs = (manifest: ProviderManifest): number =>
	manifest.http.defaultTimeoutMs ?? 60_000;
