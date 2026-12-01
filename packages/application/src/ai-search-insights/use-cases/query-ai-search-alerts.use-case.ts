import type { AiSearchInsights, ProjectManagement } from '@rankpulse/domain';
import { maxHoursBetweenRuns } from './cron-cadence.js';

export type AiSearchAlertKind =
	| 'BrandLostCitation'
	| 'BrandSoVDropped'
	| 'CompetitorOvertook'
	| 'ProviderStalled';

export interface AiSearchAlertDto {
	kind: AiSearchAlertKind;
	severity: 'info' | 'warning' | 'critical';
	aiProvider: AiSearchInsights.AiProviderName;
	country: string;
	language: string;
	occurredAt: string;
	/** Type-specific subject — URL for `BrandLostCitation`, brand name for `CompetitorOvertook`. */
	subject: string;
	details: Record<string, number | string | null>;
}

export interface QueryAiSearchAlertsQuery {
	projectId: string;
	asOf?: Date;
}

const SOV_DROP_THRESHOLD = -0.2; // -20% week-over-week relative drop
const CITATION_STREAK_THRESHOLD_DAYS = 3;
const STREAK_LOOKBACK_DAYS = 30;
const STALLED_AFTER_HOURS = 48;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Sub-issue #64 of #27 — alert evaluator.
 *
 * Computes alerts on-the-fly against the read model. No persistence, no
 * scheduled job: each call evaluates the three alert detectors fresh. That
 * trades a slightly higher API cost for zero alerting infrastructure (no
 * new tables, no cron, no notification channels). Real notifications
 * (email / Slack / PagerDuty) become a follow-up that listens to these
 * synthesised alerts via the existing event bus.
 *
 * Detectors:
 *  - **BrandLostCitation** — own URL was cited continuously for ≥3 days
 *    inside the lookback window, and the most recent capture no longer
 *    cites it.
 *  - **BrandSoVDropped** — own-brand mention rate dropped ≥20% week-over-
 *    week in some `(provider × locale)` combination AND the prior week had
 *    at least 3 captures (avoids triggering on tiny samples).
 *  - **CompetitorOvertook** — within the window, a competitor's avg
 *    position is BETTER (numerically lower) than ours in some `(provider ×
 *    locale)` AND we have at least one own mention there.
 *  - **ProviderStalled** (#229) — a provider the project schedules has saved
 *    no answer for 48h, or for its longest gap between runs + 24h when it
 *    runs less than daily (Mon/Thu → 5 days). Catches what went unnoticed
 *    for six weeks in Oct–Nov 2026: OpenAI ran out of credit and every
 *    schedule auto-paused. Paused schedules still count, on purpose.
 *    ponytail: provider-wide — one locale still capturing hides the others
 *    stopping. Key it per (provider × prompt × locale) if that bites.
 */
export class QueryAiSearchAlertsUseCase {
	constructor(private readonly readModel: AiSearchInsights.LlmAnswerReadModel) {}

	async execute(query: QueryAiSearchAlertsQuery): Promise<readonly AiSearchAlertDto[]> {
		const asOf = query.asOf ?? new Date();
		const projectId = query.projectId as ProjectManagement.ProjectId;
		const lookback = {
			from: new Date(asOf.getTime() - STREAK_LOOKBACK_DAYS * 24 * 60 * 60 * 1000),
			to: asOf,
		};
		const [streaks, weeklyDelta, leads, captureHealth] = await Promise.all([
			this.readModel.ownCitationStreaksForProject(projectId, lookback),
			this.readModel.weeklySovDeltaForProject(projectId, asOf),
			this.readModel.positionLeadsForProject(projectId, lookback),
			this.readModel.captureHealthForProject(projectId),
		]);

		const alerts: AiSearchAlertDto[] = captureHealth.flatMap((h) => stalledAlert(h, asOf));

		for (const s of streaks) {
			if (s.streakDays < CITATION_STREAK_THRESHOLD_DAYS) continue;
			if (s.currentlyCited) continue;
			alerts.push({
				kind: 'BrandLostCitation',
				severity: 'warning',
				aiProvider: s.aiProvider,
				country: s.country,
				language: s.language,
				occurredAt: s.lastSeenAt.toISOString(),
				subject: s.url,
				details: {
					domain: s.domain,
					streakDays: s.streakDays,
				},
			});
		}

		for (const d of weeklyDelta) {
			if (d.lastWeekTotal < CITATION_STREAK_THRESHOLD_DAYS) continue;
			if (d.relativeDelta === null) continue;
			if (d.relativeDelta > SOV_DROP_THRESHOLD) continue;
			alerts.push({
				kind: 'BrandSoVDropped',
				severity: d.relativeDelta <= -0.5 ? 'critical' : 'warning',
				aiProvider: d.aiProvider,
				country: d.country,
				language: d.language,
				occurredAt: asOf.toISOString(),
				subject: `${d.aiProvider} · ${d.country.toLowerCase()}-${d.language}`,
				details: {
					thisWeekRate: d.thisWeekRate,
					lastWeekRate: d.lastWeekRate,
					relativeDelta: d.relativeDelta,
					thisWeekTotal: d.thisWeekTotal,
					lastWeekTotal: d.lastWeekTotal,
				},
			});
		}

		for (const l of leads) {
			if (l.ownAvgPosition === null) continue;
			if (l.competitorAvgPosition === null) continue;
			if (l.competitorAvgPosition >= l.ownAvgPosition) continue;
			alerts.push({
				kind: 'CompetitorOvertook',
				severity: 'warning',
				aiProvider: l.aiProvider,
				country: l.country,
				language: l.language,
				occurredAt: asOf.toISOString(),
				subject: l.competitorBrand,
				details: {
					ownAvgPosition: l.ownAvgPosition,
					competitorAvgPosition: l.competitorAvgPosition,
					gap: l.ownAvgPosition - l.competitorAvgPosition,
				},
			});
		}

		// Most-actionable first: critical drops, then warnings, then infos.
		const severityOrder: Record<AiSearchAlertDto['severity'], number> = {
			critical: 0,
			warning: 1,
			info: 2,
		};
		alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
		return alerts;
	}
}

const stalledAlert = (h: AiSearchInsights.AiProviderCaptureHealth, asOf: Date): AiSearchAlertDto[] => {
	const allowedHours = Math.max(STALLED_AFTER_HOURS, ...h.crons.map((c) => maxHoursBetweenRuns(c) + 24));
	const silentSince = h.lastCapturedAt ?? h.firstScheduledAt;
	if (asOf.getTime() - silentSince.getTime() <= allowedHours * HOUR_MS) return [];
	return [
		{
			kind: 'ProviderStalled',
			severity: 'critical',
			aiProvider: h.aiProvider,
			// Provider-wide, not per locale.
			country: '',
			language: '',
			occurredAt: asOf.toISOString(),
			subject: h.aiProvider,
			details: {
				lastAnswerAt: h.lastCapturedAt?.toISOString() ?? null,
				hoursSinceLastAnswer: h.lastCapturedAt
					? Math.floor((asOf.getTime() - h.lastCapturedAt.getTime()) / HOUR_MS)
					: null,
				enabledSchedules: h.enabledSchedules,
				schedules: h.schedules,
			},
		},
	];
};
