import { AiSearchInsights, type ProjectManagement } from '@rankpulse/domain';

export interface RecalculateLlmAnswerMentionsCommand {
	projectId: string;
}

export interface RecalculateLlmAnswerMentionsResult {
	scanned: number;
	updated: number;
}

// ponytail: loads every answer of the project in one go (~1k rows, a few MB
// of raw text per project today). Page by capturedAt if a project grows past
// tens of thousands of answers.
const ALL_TIME = { from: new Date(0), limit: 1_000_000 } as const;

/**
 * #227 backfill: re-derives brand attribution (mentions + own-domain
 * citations) of every answer already stored for a project, from its saved
 * `rawText` and the project's current watchlist. No LLM call is repeated.
 * Idempotent — answers whose attribution is unchanged are not rewritten — so
 * the deploy pipeline runs it on every release.
 */
export class RecalculateLlmAnswerMentionsUseCase {
	constructor(
		private readonly prompts: AiSearchInsights.BrandPromptRepository,
		private readonly answers: AiSearchInsights.LlmAnswerRepository,
		private readonly watchlist: AiSearchInsights.BrandWatchlistResolver,
		private readonly extractor: AiSearchInsights.MentionExtractor,
	) {}

	async execute(cmd: RecalculateLlmAnswerMentionsCommand): Promise<RecalculateLlmAnswerMentionsResult> {
		const projectId = cmd.projectId as ProjectManagement.ProjectId;
		const watchlist = await this.watchlist.resolveForProject(projectId);
		const ownDomains = watchlist.filter((w) => w.isOwnBrand).flatMap((w) => w.ownDomains);
		const answers = await this.answers.listForProject(projectId, { ...ALL_TIME, to: new Date() });

		let updated = 0;
		for (const answer of answers) {
			const citations = answer.citations.map((c) => AiSearchInsights.Citation.fromUrl(c.url, ownDomains));
			const { mentions } = await this.extractor.extract({
				rawText: answer.rawText,
				promptText: await this.promptText(answer.brandPromptId),
				location: answer.location,
				watchlist,
				citations,
			});
			if (sameJson(mentions, answer.mentions) && sameJson(citations, answer.citations)) continue;
			answer.reattribute({ mentions, citations });
			await this.answers.saveAttribution(answer);
			updated++;
		}
		return { scanned: answers.length, updated };
	}

	private readonly promptTexts = new Map<string, string>();

	private async promptText(id: AiSearchInsights.BrandPromptId): Promise<string> {
		let text = this.promptTexts.get(id);
		if (text === undefined) {
			// Answers outlive deleted prompts; the extractor only needs the text as context.
			text = (await this.prompts.findById(id))?.text.value ?? '';
			this.promptTexts.set(id, text);
		}
		return text;
	}
}

const sameJson = (a: readonly { toJSON(): unknown }[], b: readonly { toJSON(): unknown }[]): boolean =>
	JSON.stringify(a.map((x) => x.toJSON())) === JSON.stringify(b.map((x) => x.toJSON()));
