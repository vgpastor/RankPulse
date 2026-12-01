/**
 * Re-derive brand mentions (and own-domain citations) of every stored LLM
 * answer, for every project that has answers (#227).
 *
 * Answers captured before #227 were stored with `mentions: []` because the
 * LLM-judge extractor never ran in production. The lexical extractor is
 * deterministic, so re-running it over the saved `rawText` restores the
 * history without calling any LLM again. It also keeps old answers in step
 * when a project's watchlist (own domains, competitors) changes.
 *
 * Idempotent; the release workflow runs it on every deploy.
 *
 * Usage from repo root:
 *   pnpm --filter @rankpulse/api recalculate:ai-mentions
 */
import { AiSearchInsights as AiSearchInsightsUseCases } from '@rankpulse/application';
import { AiSearchInsights as AiSearchInsightsInfra, DrizzlePersistence } from '@rankpulse/infrastructure';

async function main(): Promise<void> {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}
	const client = DrizzlePersistence.createDrizzleClient({ connectionString });
	try {
		const useCase = new AiSearchInsightsUseCases.RecalculateLlmAnswerMentionsUseCase(
			new DrizzlePersistence.DrizzleBrandPromptRepository(client.db),
			new DrizzlePersistence.DrizzleLlmAnswerRepository(client.db),
			new DrizzlePersistence.ProjectBrandWatchlistResolver(client.db),
			new AiSearchInsightsInfra.LexicalMentionExtractor(),
		);
		const projects = await client.sql<{ project_id: string }[]>`
			SELECT DISTINCT project_id FROM llm_answers
		`;
		let failed = 0;
		for (const { project_id: projectId } of projects) {
			try {
				const result = await useCase.execute({ projectId });
				console.log(
					`[recalculate-ai-mentions] project=${projectId} scanned=${result.scanned} updated=${result.updated}`,
				);
			} catch (err) {
				// One bad row must not stop the other projects.
				failed++;
				console.error(`[recalculate-ai-mentions] project=${projectId} failed:`, err);
			}
		}
		if (failed > 0) process.exitCode = 1;
	} finally {
		await client.close();
	}
}

main().catch((err) => {
	console.error('recalculate-ai-mentions failed:', err);
	process.exit(1);
});
