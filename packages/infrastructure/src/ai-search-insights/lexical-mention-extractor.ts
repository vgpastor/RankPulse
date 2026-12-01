import { AiSearchInsights } from '@rankpulse/domain';

/**
 * Deterministic `MentionExtractor`: finds watchlist brands in the answer text
 * by name/alias, with no LLM call.
 *
 * Replaced the Anthropic LLM-judge (#227): that adapter only ran when the
 * worker had `ANTHROPIC_API_KEY`, which production never had, so every answer
 * was stored with `mentions: []`. Lexical matching is free, needs no secret,
 * gives the same result on every run (so historical answers can be
 * re-extracted safely) and covers how LLMs actually write the brands:
 * "QR-Patrol" / "QR Patrol" / "QRpatrol", "PatrolTech" / "Patrol Tech".
 *
 * ponytail: sentiment is always `neutral` — the judge was the only source of
 * sentiment and it never ran. Add a sentiment pass when a widget needs it.
 */
export class LexicalMentionExtractor implements AiSearchInsights.MentionExtractor {
	async extract(
		input: AiSearchInsights.MentionExtractorInput,
	): Promise<AiSearchInsights.MentionExtractorResult> {
		// Brand names inside URLs (utm-tagged links, slugs like
		// `/tracktik-security-software/`) are not something the reader sees.
		const text = input.rawText.replace(/https?:\/\/[^\s)\]>]+/gi, ' ');

		const found = input.watchlist
			.map((entry) => ({ entry, at: firstIndexOf(text, entry) }))
			.filter((f): f is { entry: AiSearchInsights.BrandWatchEntry; at: number } => f.at !== null)
			.sort((a, b) => a.at - b.at);

		const mentions = found.map(({ entry }, i) =>
			AiSearchInsights.BrandMention.create({
				brand: entry.name,
				position: i + 1,
				sentiment: 'neutral',
				citedUrl: citationOf(entry, input.citations),
				isOwnBrand: entry.isOwnBrand,
			}),
		);
		return { mentions, judgeTokenUsage: AiSearchInsights.TokenUsage.zero(), judgeCostCents: 0 };
	}
}

const firstIndexOf = (text: string, entry: AiSearchInsights.BrandWatchEntry): number | null => {
	let best: number | null = null;
	for (const term of entry.allMatchTerms()) {
		const pattern = termPattern(term);
		if (!pattern) continue;
		const match = pattern.exec(text);
		if (match && (best === null || match.index < best)) best = match.index;
	}
	return best;
};

// Hyphens of every kind (LLMs love U+2011), whitespace and underscores.
const SEPARATOR = '[\\s\\p{Pd}_]';

/**
 * A term becomes a case-insensitive, whole-word pattern. Where the term has a
 * word break — a separator ("QR-Patrol", "Trackforce Valiant") or a case hump
 * ("PatrolTech", "QRpatrol") — the text may use any separator or none.
 * Terms without a break ("Guardtour", derived from a domain) match only as
 * written, so generic phrases like "guard tour" don't count as the brand.
 * Parenthesised notes in operator labels ("Silvertrac (real … domain)") are
 * not part of the name.
 */
const termPattern = (term: string): RegExp | null => {
	const name = term.replace(/\([^)]*\)/g, ' ').trim();
	if (name.length === 0) return null;
	const words = name
		.split(new RegExp(`${SEPARATOR}+`, 'u'))
		.flatMap((w) => w.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{Lu}{2})(?=\p{Ll})/u))
		.filter((w) => w.length > 0)
		.map(escapeRegExp);
	if (words.length === 0) return null;
	return new RegExp(`(?<![\\p{L}\\p{N}])${words.join(`${SEPARATOR}{0,3}`)}(?![\\p{L}\\p{N}])`, 'iu');
};

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const citationOf = (
	entry: AiSearchInsights.BrandWatchEntry,
	citations: readonly AiSearchInsights.Citation[],
): string | null =>
	citations.find((c) => entry.ownDomains.some((d) => c.domain === d || c.domain.endsWith(`.${d}`)))?.url ??
	null;
