import type { ProjectManagement } from '@rankpulse/domain';
import { Uuid } from '@rankpulse/shared';
import { InMemoryLlmAnswerReadModel } from '@rankpulse/testing';
import { describe, expect, it } from 'vitest';
import { QueryAiSearchAlertsUseCase } from './query-ai-search-alerts.use-case.js';

const ONE_DAY = 24 * 60 * 60 * 1000;

describe('QueryAiSearchAlertsUseCase', () => {
	it('returns no alerts when there are no captures', async () => {
		const projectId = Uuid.generate() as ProjectManagement.ProjectId;
		const readModel = new InMemoryLlmAnswerReadModel();
		const useCase = new QueryAiSearchAlertsUseCase(readModel);
		const alerts = await useCase.execute({ projectId });
		expect(alerts).toEqual([]);
	});

	it('flags BrandLostCitation when an own URL streak is broken in the most recent capture', async () => {
		const projectId = Uuid.generate() as ProjectManagement.ProjectId;
		const readModel = new InMemoryLlmAnswerReadModel();
		const baseDay = new Date('2026-05-01T07:00:00Z');
		// Days 1-4 cite the URL; day 5 does not.
		readModel.setRows([
			...[0, 1, 2, 3].map((d) => ({
				id: `r${d}`,
				brandPromptId: 'p1',
				projectId,
				aiProvider: 'openai' as const,
				country: 'ES',
				language: 'es',
				mentions: [],
				citations: [{ url: 'https://patroltech.com/features', domain: 'patroltech.com', isOwnDomain: true }],
				capturedAt: new Date(baseDay.getTime() + d * ONE_DAY),
			})),
			{
				id: 'r4',
				brandPromptId: 'p1',
				projectId,
				aiProvider: 'openai',
				country: 'ES',
				language: 'es',
				mentions: [],
				citations: [],
				capturedAt: new Date(baseDay.getTime() + 4 * ONE_DAY),
			},
		]);
		const useCase = new QueryAiSearchAlertsUseCase(readModel);
		const alerts = await useCase.execute({
			projectId,
			asOf: new Date(baseDay.getTime() + 4 * ONE_DAY + 60_000),
		});
		const lost = alerts.find((a) => a.kind === 'BrandLostCitation');
		expect(lost).toBeDefined();
		expect(lost?.subject).toBe('https://patroltech.com/features');
	});

	it('flags CompetitorOvertook when a competitor avg position is better', async () => {
		const projectId = Uuid.generate() as ProjectManagement.ProjectId;
		const readModel = new InMemoryLlmAnswerReadModel();
		const day = new Date('2026-05-05T07:00:00Z');
		readModel.setRows([
			{
				id: 'r1',
				brandPromptId: 'p1',
				projectId,
				aiProvider: 'openai',
				country: 'ES',
				language: 'es',
				mentions: [
					{ brand: 'Patroltech', isOwnBrand: true, position: 3, citedUrl: null },
					{ brand: 'Tracktik', isOwnBrand: false, position: 1, citedUrl: null },
				],
				citations: [],
				capturedAt: day,
			},
		]);
		const useCase = new QueryAiSearchAlertsUseCase(readModel);
		const alerts = await useCase.execute({
			projectId,
			asOf: new Date(day.getTime() + 60_000),
		});
		const overtook = alerts.find((a) => a.kind === 'CompetitorOvertook');
		expect(overtook).toBeDefined();
		expect(overtook?.subject).toBe('Tracktik');
		expect(overtook?.details.competitorAvgPosition).toBe(1);
		expect(overtook?.details.ownAvgPosition).toBe(3);
	});

	it('does not flag CompetitorOvertook when own brand is ahead', async () => {
		const projectId = Uuid.generate() as ProjectManagement.ProjectId;
		const readModel = new InMemoryLlmAnswerReadModel();
		const day = new Date('2026-05-05T07:00:00Z');
		readModel.setRows([
			{
				id: 'r1',
				brandPromptId: 'p1',
				projectId,
				aiProvider: 'openai',
				country: 'ES',
				language: 'es',
				mentions: [
					{ brand: 'Patroltech', isOwnBrand: true, position: 1, citedUrl: null },
					{ brand: 'Tracktik', isOwnBrand: false, position: 3, citedUrl: null },
				],
				citations: [],
				capturedAt: day,
			},
		]);
		const useCase = new QueryAiSearchAlertsUseCase(readModel);
		const alerts = await useCase.execute({
			projectId,
			asOf: new Date(day.getTime() + 60_000),
		});
		expect(alerts.filter((a) => a.kind === 'CompetitorOvertook')).toEqual([]);
	});

	describe('ProviderStalled (#229)', () => {
		const asOf = new Date('2026-12-01T12:00:00Z');
		const hoursAgo = (h: number) => new Date(asOf.getTime() - h * 60 * 60 * 1000);

		const stalledAlerts = async (
			capturedHoursAgo: number[],
			schedules: { cron: string; enabled: boolean; createdHoursAgo?: number }[],
		) => {
			const projectId = Uuid.generate() as ProjectManagement.ProjectId;
			const readModel = new InMemoryLlmAnswerReadModel();
			readModel.setRows(
				capturedHoursAgo.map((h, i) => ({
					id: `r${i}`,
					brandPromptId: 'p1',
					projectId,
					aiProvider: 'anthropic' as const,
					country: 'ES',
					language: 'es',
					mentions: [],
					citations: [],
					capturedAt: hoursAgo(h),
				})),
			);
			readModel.setSchedules(
				schedules.map((s) => ({
					projectId,
					aiProvider: 'anthropic' as const,
					cron: s.cron,
					enabled: s.enabled,
					createdAt: hoursAgo(s.createdHoursAgo ?? 24 * 90),
				})),
			);
			const alerts = await new QueryAiSearchAlertsUseCase(readModel).execute({ projectId, asOf });
			return alerts.filter((a) => a.kind === 'ProviderStalled');
		};

		it('fires when a daily provider has saved no answer for more than 48h', async () => {
			const alerts = await stalledAlerts([49, 73], [{ cron: '0 7 * * *', enabled: true }]);

			expect(alerts).toEqual([
				{
					kind: 'ProviderStalled',
					severity: 'critical',
					aiProvider: 'anthropic',
					country: '',
					language: '',
					occurredAt: asOf.toISOString(),
					subject: 'anthropic',
					details: {
						lastAnswerAt: hoursAgo(49).toISOString(),
						hoursSinceLastAnswer: 49,
						enabledSchedules: 1,
						schedules: 1,
					},
				},
			]);
		});

		it('stays quiet while a daily provider is within 48h', async () => {
			expect(await stalledAlerts([47], [{ cron: '0 7 * * *', enabled: true }])).toEqual([]);
		});

		it('allows for the gap between runs of a twice-weekly schedule (Mon/Thu: 4-day gap + 24h)', async () => {
			const schedule = [{ cron: '0 7 * * 1,4', enabled: true }];
			expect(await stalledAlerts([119], schedule)).toEqual([]);
			expect(await stalledAlerts([121], schedule)).toHaveLength(1);
		});

		it('fires when every schedule was auto-paused (out of credit) and answers stopped', async () => {
			const alerts = await stalledAlerts([24 * 40], [{ cron: '0 7 * * 1,4', enabled: false }]);
			expect(alerts[0]?.details).toMatchObject({ enabledSchedules: 0, schedules: 1 });
		});

		it('fires when a provider scheduled over 48h ago never saved an answer', async () => {
			const alerts = await stalledAlerts([], [{ cron: '0 7 * * *', enabled: true, createdHoursAgo: 72 }]);
			expect(alerts[0]?.details).toMatchObject({ lastAnswerAt: null, hoursSinceLastAnswer: null });
		});

		it('gives a freshly scheduled provider time for its first capture', async () => {
			expect(await stalledAlerts([], [{ cron: '0 7 * * *', enabled: true, createdHoursAgo: 2 }])).toEqual([]);
		});

		it('ignores providers the project no longer schedules', async () => {
			expect(await stalledAlerts([24 * 60], [])).toEqual([]);
		});
	});
});
