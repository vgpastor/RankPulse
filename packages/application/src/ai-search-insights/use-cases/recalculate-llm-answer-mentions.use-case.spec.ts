import { AiSearchInsights, ProjectManagement } from '@rankpulse/domain';
import { Uuid } from '@rankpulse/shared';
import {
	InMemoryBrandPromptRepository,
	InMemoryLlmAnswerRepository,
	ScriptedMentionExtractor,
	StaticBrandWatchlistResolver,
} from '@rankpulse/testing';
import { describe, expect, it } from 'vitest';
import { RecalculateLlmAnswerMentionsUseCase } from './recalculate-llm-answer-mentions.use-case.js';

const watchlist = [
	AiSearchInsights.BrandWatchEntry.create({
		name: 'PatrolTech',
		aliases: [],
		ownDomains: ['patroltech.online'],
		isOwnBrand: true,
	}),
];

const patrolTechMention = AiSearchInsights.BrandMention.create({
	brand: 'PatrolTech',
	position: 1,
	sentiment: 'neutral',
	citedUrl: null,
	isOwnBrand: true,
});

const storedAnswer = (projectId: string) =>
	AiSearchInsights.LlmAnswer.record({
		id: Uuid.generate() as AiSearchInsights.LlmAnswerId,
		brandPromptId: Uuid.generate() as AiSearchInsights.BrandPromptId,
		projectId: projectId as ProjectManagement.ProjectId,
		aiProvider: 'openai',
		model: 'gpt-5-mini',
		location: ProjectManagement.LocationLanguage.create({ country: 'ES', language: 'es' }),
		rawText: 'PatrolTech ofrece plan gratuito.',
		// As stored before #227: no mentions, own citation not recognised.
		mentions: [],
		citations: [AiSearchInsights.Citation.fromUrl('https://patroltech.online/precios', [])],
		tokenUsage: AiSearchInsights.TokenUsage.zero(),
		costCents: 1,
		rawPayloadId: null,
		now: new Date('2026-10-15T07:00:00Z'),
	});

const setup = async (projectId: string) => {
	const answers = new InMemoryLlmAnswerRepository();
	const extractor = new ScriptedMentionExtractor();
	extractor.setNext({ mentions: [patrolTechMention] });
	const useCase = new RecalculateLlmAnswerMentionsUseCase(
		new InMemoryBrandPromptRepository(),
		answers,
		new StaticBrandWatchlistResolver(watchlist),
		extractor,
	);
	const answer = storedAnswer(projectId);
	await answers.save(answer);
	return { answers, useCase, answer };
};

describe('RecalculateLlmAnswerMentionsUseCase', () => {
	it('re-extracts mentions and own-domain citations of answers already stored', async () => {
		const projectId = Uuid.generate();
		const { answers, useCase, answer } = await setup(projectId);

		const result = await useCase.execute({ projectId });

		expect(result).toEqual({ scanned: 1, updated: 1 });
		const reloaded = await answers.findById(answer.id);
		expect(reloaded?.mentions.map((m) => m.toJSON())).toEqual([patrolTechMention.toJSON()]);
		expect(reloaded?.citations.map((c) => c.isOwnDomain)).toEqual([true]);
	});

	it('is idempotent: a second pass changes nothing', async () => {
		const projectId = Uuid.generate();
		const { useCase } = await setup(projectId);

		await useCase.execute({ projectId });
		expect(await useCase.execute({ projectId })).toEqual({ scanned: 1, updated: 0 });
	});

	it("leaves other projects' answers alone", async () => {
		const { answers, useCase, answer } = await setup(Uuid.generate());

		expect(await useCase.execute({ projectId: Uuid.generate() })).toEqual({ scanned: 0, updated: 0 });
		expect((await answers.findById(answer.id))?.mentions).toEqual([]);
	});
});
