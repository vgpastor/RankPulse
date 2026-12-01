import { AiSearchInsights, ProjectManagement } from '@rankpulse/domain';
import { describe, expect, it } from 'vitest';
import { LexicalMentionExtractor } from './lexical-mention-extractor.js';
import { OPENAI_ES_COMPARATIVA_RONDAS, OPENAI_GB_GUARD_TOUR_SHORTLIST } from './real-llm-answers.fixture.js';

const entry = (name: string, aliases: string[], ownDomains: string[], isOwnBrand = false) =>
	AiSearchInsights.BrandWatchEntry.create({ name, aliases, ownDomains, isOwnBrand });

// Mirrors the production watchlist of "PatrolTech EN" / "PatrolTech ES"
// (own brand from the project name + domain aliases, competitor labels as
// operators typed them).
const patrolTechEn = [
	entry(
		'PatrolTech',
		['Guardtour', 'Patroltech', 'Rondasoffline', 'Securityguardtour'],
		['guardtour.app', 'patroltech.online', 'rondasoffline.com', 'securityguardtour.com'],
		true,
	),
	entry('QR-Patrol', ['Qrpatrol'], ['qrpatrol.com']),
	entry('Silvertrac', ['Silvertracsoftware'], ['silvertracsoftware.com']),
	entry('Trackforce Valiant', ['Trackforce'], ['trackforce.com']),
	entry('TrackTik', [], ['tracktik.com']),
	entry('Guard1', [], ['guard1.com']),
];

const patrolTechEs = [
	entry(
		'PatrolTech',
		['Patroltech', 'Softwarerondas', 'Comparadordecontrolrondas', 'Controlderondas'],
		['patroltech.online', 'softwarerondas.com', 'comparadordecontrolrondas.com', 'controlderondas.es'],
		true,
	),
	entry('QRpatrol', [], ['qrpatrol.com']),
	entry('Silvertrac (real dataforseo-indexed domain)', ['Silvertracsoftware'], ['silvertracsoftware.com']),
	entry('Trackforce Valiant', ['Trackforce'], ['trackforce.com']),
	entry('TrackTik', [], ['tracktik.com']),
	entry('Vigilant.es', ['Vigilant'], ['vigilant.es']),
];

const extract = (
	rawText: string,
	watchlist: readonly AiSearchInsights.BrandWatchEntry[],
	citationUrls: string[] = [],
) =>
	new LexicalMentionExtractor().extract({
		rawText,
		promptText: 'irrelevant',
		location: ProjectManagement.LocationLanguage.create({ country: 'GB', language: 'en' }),
		watchlist,
		citations: citationUrls.map((u) => AiSearchInsights.Citation.fromUrl(u, [])),
	});

const summary = (mentions: readonly AiSearchInsights.BrandMention[]) =>
	mentions.map((m) => [m.brand, m.position, m.isOwnBrand]);

describe('LexicalMentionExtractor', () => {
	it('finds own brand and the four competitors in a real OpenAI answer, ordered by first appearance', async () => {
		const { mentions } = await extract(OPENAI_GB_GUARD_TOUR_SHORTLIST, patrolTechEn);

		expect(summary(mentions)).toEqual([
			['TrackTik', 1, false],
			['Trackforce Valiant', 2, false],
			['Silvertrac', 3, false],
			['QR-Patrol', 4, false],
			['PatrolTech', 5, true],
		]);
	});

	it('finds the same brands in a real Spanish answer, with dirty competitor labels', async () => {
		const { mentions } = await extract(OPENAI_ES_COMPARATIVA_RONDAS, patrolTechEs);

		expect(summary(mentions)).toEqual([
			['TrackTik', 1, false],
			['Trackforce Valiant', 2, false],
			['Silvertrac (real dataforseo-indexed domain)', 3, false],
			['PatrolTech', 4, true],
			['QRpatrol', 5, false],
		]);
	});

	it.each([
		'Patrol Tech',
		'Patrol-Tech',
		'PATROLTECH',
		'patroltech.online',
	])('matches the own brand written as "%s"', async (written) => {
		const { mentions } = await extract(`Try ${written} for small teams.`, patrolTechEn);
		expect(summary(mentions)).toEqual([['PatrolTech', 1, true]]);
	});

	it.each([
		'QR-Patrol',
		'QR Patrol',
		'QRpatrol',
		'QRPatrol',
		'QR‑Patrol',
		'QR - Patrol',
	])('matches every spelling of QR-Patrol: "%s"', async (written) => {
		const { mentions } = await extract(`${written} is popular.`, patrolTechEs);
		expect(summary(mentions)).toEqual([['QRpatrol', 1, false]]);
	});

	it('does not match brand terms inside longer words or generic phrases', async () => {
		const { mentions } = await extract(
			'Los vigilantes usan software de guard tour; patrol technology and trackforcers are not brands.',
			[...patrolTechEn, ...patrolTechEs.slice(-1)],
		);
		expect(mentions).toEqual([]);
	});

	it('ignores brand names that only appear inside URLs', async () => {
		const { mentions } = await extract(
			'See https://www.trackforce.com/tracktik-security-software/ for details.',
			patrolTechEn,
		);
		expect(mentions).toEqual([]);
	});

	it("links a mention to the answer's citation of that brand's domain", async () => {
		const { mentions } = await extract('TrackTik leads the market.', patrolTechEn, [
			'https://www.g2.com/products/tracktik',
			'https://tracktik.com/guard-tour?utm_source=openai',
		]);
		expect(mentions[0]?.citedUrl).toBe('https://tracktik.com/guard-tour?utm_source=openai');
	});

	it('costs nothing: no judge tokens are billed', async () => {
		const result = await extract(OPENAI_GB_GUARD_TOUR_SHORTLIST, patrolTechEn);
		expect(result.judgeCostCents).toBe(0);
		expect(result.judgeTokenUsage.inputTokens).toBe(0);
	});
});
