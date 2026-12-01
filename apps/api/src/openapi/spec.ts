import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import {
	AiSearchInsightsContracts,
	CompetitorIntelligenceContracts,
	IdentityAccessContracts,
	ProjectManagementContracts,
	ProviderConnectivityContracts,
	RankTrackingContracts,
	SearchConsoleInsightsContracts,
} from '@rankpulse/contracts';
import { z } from 'zod';

// Augment the global Zod prototype with .openapi() helpers so the registry
// can introspect schema metadata. Must be called before any registry.register*.
extendZodWithOpenApi(z);

const ApiTokenAuthHeader = 'bearerAuth';

/**
 * Hand-rolled OpenAPI 3 generator. We deliberately do NOT use
 * `@nestjs/swagger`'s reflection because @nestjs/swagger 8 crashes when route
 * parameters are typed as Zod-derived type aliases (the runtime type metadata
 * collapses to `Object` or `null` and the explorer dereferences it).
 *
 * Driving the spec from the Zod contracts directly is also the right thing
 * architecturally: contracts is the single source of truth, so the spec is
 * always in sync with what the controllers validate.
 */
export function buildOpenApiDocument(): unknown {
	const registry = new OpenAPIRegistry();

	registry.registerComponent('securitySchemes', ApiTokenAuthHeader, {
		type: 'http',
		scheme: 'bearer',
		bearerFormat: 'JWT',
	});

	const ProblemDetails = registry.register(
		'ProblemDetails',
		z.object({
			type: z.string(),
			title: z.string(),
			status: z.number().int(),
			detail: z.string().optional(),
			code: z.string().optional(),
		}),
	);

	const errorResponses = (
		statuses: readonly number[],
	): Record<string, { description: string; content: Record<string, { schema: unknown }> }> => {
		const out: Record<string, { description: string; content: Record<string, { schema: unknown }> }> = {};
		for (const s of statuses) {
			out[String(s)] = {
				description: PROBLEM_DESCRIPTIONS[s] ?? 'Error',
				content: { 'application/json': { schema: ProblemDetails } },
			};
		}
		return out;
	};

	// ---- identity-access ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/auth/register',
		summary: 'Register a new organization with its owner user',
		tags: ['identity-access'],
		request: {
			body: {
				content: {
					'application/json': { schema: IdentityAccessContracts.RegisterOrganizationRequest },
				},
			},
		},
		responses: {
			201: {
				description: 'Organization, user and OWNER membership created',
				content: { 'application/json': { schema: IdentityAccessContracts.RegisterOrganizationResponse } },
			},
			...errorResponses([400, 409]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/auth/login',
		summary: 'Authenticate with email + password and receive a JWT',
		tags: ['identity-access'],
		request: {
			body: { content: { 'application/json': { schema: IdentityAccessContracts.LoginRequest } } },
		},
		responses: {
			200: {
				description: 'Access token + user descriptor',
				content: {
					'application/json': {
						schema: z.object({
							accessToken: z.string(),
							expiresAt: z.string().datetime(),
							user: z.object({
								userId: z.string().uuid(),
								email: z.string().email(),
								name: z.string(),
							}),
						}),
					},
				},
			},
			...errorResponses([400, 401]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/me',
		summary: 'Return the authenticated user with active memberships',
		tags: ['identity-access'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		responses: {
			200: {
				description: 'Current user',
				content: { 'application/json': { schema: IdentityAccessContracts.MeResponse } },
			},
			...errorResponses([401, 404]),
		},
	});

	// ---- project-management ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/projects',
		summary: 'Create a new project in an organization',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			body: { content: { 'application/json': { schema: ProjectManagementContracts.CreateProjectRequest } } },
		},
		responses: {
			201: {
				description: 'Created project',
				content: { 'application/json': { schema: ProjectManagementContracts.ProjectDto } },
			},
			...errorResponses([400, 401, 403, 409]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects',
		summary: 'List projects in an organization',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			query: z.object({ organizationId: z.string().uuid() }),
		},
		responses: {
			200: {
				description: 'Projects',
				content: { 'application/json': { schema: z.array(ProjectManagementContracts.ProjectDto) } },
			},
			...errorResponses([401, 403]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{id}',
		summary: 'Get a single project by id',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ id: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Project',
				content: { 'application/json': { schema: ProjectManagementContracts.ProjectDto } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{id}/freshness',
		summary: '#172 — Data-freshness summary across all linked subsystems',
		description:
			'Single round-trip summary of when each upstream data subsystem (rankings, ai-search, gsc, ga4, bing, pagespeed, clarity) last ingested for the project. Each source returns `lastSeenAt` (null if no data yet) + `count` (rows / linked entities depending on source). Use this in daily health checks to answer "is everything fresh? what is stale?" without iterating per-subsystem endpoints.',
		tags: ['project-management', 'observability'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ id: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Project freshness summary',
				content: { 'application/json': { schema: ProjectManagementContracts.ProjectFreshnessResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/projects/{id}/competitors',
		summary: 'Track a competitor for a project (idempotent)',
		description:
			'Idempotent ensure-and-refeed. If the competitor already exists for this project, returns the existing id with `created: false` and re-publishes the CompetitorAdded event so the auto-schedule handlers backfill any missing feeders (wayback, ranked-keywords, domain-intersection). The downstream scheduler dedupes by systemParamKey, so healthy schedules are no-ops.',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ id: z.string().uuid() }),
			body: { content: { 'application/json': { schema: ProjectManagementContracts.AddCompetitorRequest } } },
		},
		responses: {
			200: {
				description: 'Competitor id + whether the call created a new row or refed an existing one',
				content: {
					'application/json': {
						schema: z.object({
							competitorId: z.string().uuid(),
							created: z.boolean(),
						}),
					},
				},
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/projects/{id}/keywords',
		summary: 'Import keywords (batch) into a project keyword list',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ id: z.string().uuid() }),
			body: { content: { 'application/json': { schema: ProjectManagementContracts.ImportKeywordsRequest } } },
		},
		responses: {
			201: {
				description: 'List id and number added',
				content: {
					'application/json': {
						schema: z.object({ keywordListId: z.string().uuid(), added: z.number().int() }),
					},
				},
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	// ---- portfolios (project-management) ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/organizations/{orgId}/portfolios',
		summary: 'Create a portfolio in an organization',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ orgId: z.string().uuid() }),
			body: {
				content: { 'application/json': { schema: ProjectManagementContracts.CreatePortfolioRequest } },
			},
		},
		responses: {
			201: {
				description: 'Portfolio id',
				content: { 'application/json': { schema: z.object({ portfolioId: z.string().uuid() }) } },
			},
			...errorResponses([400, 401, 403]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/organizations/{orgId}/portfolios',
		summary: 'List portfolios in an organization',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ orgId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Portfolios',
				content: { 'application/json': { schema: z.array(ProjectManagementContracts.PortfolioDto) } },
			},
			...errorResponses([401, 403]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/portfolios/{id}',
		summary: 'Get a portfolio by id',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ id: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Portfolio',
				content: { 'application/json': { schema: ProjectManagementContracts.PortfolioDto } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'patch',
		path: '/api/v1/portfolios/{id}',
		summary: 'Rename a portfolio',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ id: z.string().uuid() }),
			body: {
				content: { 'application/json': { schema: ProjectManagementContracts.RenamePortfolioRequest } },
			},
		},
		responses: {
			200: {
				description: 'Updated portfolio',
				content: { 'application/json': { schema: ProjectManagementContracts.PortfolioDto } },
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'delete',
		path: '/api/v1/portfolios/{id}',
		summary: 'Delete a portfolio (rejects if any project still references it)',
		tags: ['project-management'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ id: z.string().uuid() }) },
		responses: {
			204: { description: 'Deleted' },
			...errorResponses([401, 403, 404, 409]),
		},
	});

	// ---- provider-connectivity ----

	registry.registerPath({
		method: 'get',
		path: '/api/v1/providers',
		summary: 'List active providers and their endpoint catalogue',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		responses: {
			200: {
				description: 'Providers',
				content: { 'application/json': { schema: z.array(ProviderConnectivityContracts.ProviderDto) } },
			},
			...errorResponses([401]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/providers/{providerId}/credentials',
		summary: 'Register a new credential bound to an org / portfolio / project / domain scope',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ providerId: z.string() }),
			body: {
				content: { 'application/json': { schema: ProviderConnectivityContracts.RegisterCredentialRequest } },
			},
		},
		responses: {
			201: {
				description: 'Credential registered',
				content: {
					'application/json': {
						schema: z.object({ credentialId: z.string().uuid(), lastFour: z.string() }),
					},
				},
			},
			...errorResponses([400, 401, 403, 409]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/providers/{providerId}/endpoints/{endpointId}/schedule',
		summary: 'Schedule a recurring fetch for the given (project, endpoint, params)',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ providerId: z.string(), endpointId: z.string() }),
			body: {
				content: { 'application/json': { schema: ProviderConnectivityContracts.ScheduleEndpointRequest } },
			},
		},
		responses: {
			201: {
				description: 'Scheduled job definition id',
				content: { 'application/json': { schema: z.object({ definitionId: z.string().uuid() }) } },
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'post',
		path: '/api/v1/providers/{providerId}/job-definitions/{definitionId}/run-now',
		summary: 'Trigger an immediate one-off run of an existing job definition',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ providerId: z.string(), definitionId: z.string().uuid() }) },
		responses: {
			201: {
				description: 'Run enqueued',
				content: {
					'application/json': {
						schema: z.object({ runId: z.string().uuid(), definitionId: z.string().uuid() }),
					},
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/providers/job-definitions/by-project/{projectId}',
		summary: 'List all job definitions scheduled for a project',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Job definitions',
				content: { 'application/json': { schema: z.array(ProviderConnectivityContracts.JobDefinitionDto) } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/providers/{providerId}/job-definitions/{definitionId}',
		summary: 'Inspect a single job definition',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ providerId: z.string(), definitionId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Job definition',
				content: { 'application/json': { schema: ProviderConnectivityContracts.JobDefinitionDto } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'patch',
		path: '/api/v1/providers/{providerId}/job-definitions/{definitionId}',
		summary: 'Update cron / params / enabled / systemParams on an existing job definition',
		description:
			'Body fields:\n' +
			'- `cron`, `params`, `enabled` — same semantics as on create.\n' +
			'- `systemParams` — patch for the orchestration bag stamped at scheduling time (`targetDomain`, `ourDomain`, `competitorDomain`, `scope`, …). Merged ON TOP of the existing def; the entity-bound whitelist (`organizationId`, `projectId`, `gscPropertyId`, `ga4PropertyId`, `trackedKeywordId`, `trackedPageId`, `wikipediaArticleId`, `bingPropertyId`, `clarityProjectId`, `monitoredDomainId`, `metaPixelId`, `metaAdAccountId`) cannot be overwritten via PATCH and is preserved from the existing def.\n\n' +
			'Unknown fields are rejected (400) — the schema is `.strict()` so a stale client sending e.g. `organizationId` at the top level surfaces immediately instead of being silently dropped (#149).\n\n' +
			'The GET response carries `params` with both user surface AND stamped systemParams merged together (storage model). To inspect which orchestration keys are present, read `params.<key>` directly.',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ providerId: z.string(), definitionId: z.string().uuid() }),
			body: {
				content: {
					'application/json': { schema: ProviderConnectivityContracts.UpdateJobDefinitionRequest },
				},
			},
		},
		responses: {
			200: {
				description: 'Updated job definition',
				content: { 'application/json': { schema: ProviderConnectivityContracts.JobDefinitionDto } },
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'delete',
		path: '/api/v1/providers/{providerId}/job-definitions/{definitionId}',
		summary: 'Unregister and delete a job definition',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ providerId: z.string(), definitionId: z.string().uuid() }) },
		responses: {
			204: { description: 'Deleted' },
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/providers/{providerId}/job-definitions/{definitionId}/runs',
		summary: 'List past runs for a job definition (most recent first, max 50)',
		tags: ['provider-connectivity'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ providerId: z.string(), definitionId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Runs',
				content: { 'application/json': { schema: z.array(ProviderConnectivityContracts.JobRunDto) } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	// ---- rank-tracking ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/rank-tracking/keywords',
		summary: 'Start tracking a keyword for a (project, domain, location, device) tuple',
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			body: {
				content: { 'application/json': { schema: RankTrackingContracts.StartTrackingKeywordRequest } },
			},
		},
		responses: {
			201: {
				description: 'Tracked keyword id (and optional auto-scheduled definition id)',
				content: {
					'application/json': { schema: RankTrackingContracts.StartTrackingKeywordResponse },
				},
			},
			...errorResponses([400, 401, 403, 404, 409]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/rankings',
		summary: 'List the latest ranking observations for a project (raw list)',
		description:
			'Returns up to 500 raw observations from the last 14 days. Multiple rows per tracked keyword — the SPA uses this for time-series charts. Each row also carries `gscPosition` (number|null): the GSC-reported average position for the (domain, query), used as a fallback when the live SERP `position` is null — e.g. brand-new domains that earn impressions but do not rank in the top-100 scrape (#200). For a deduplicated per-keyword summary with 1d/7d position deltas, use `/rankings/summary` instead.',
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Ranking observations',
				content: { 'application/json': { schema: z.array(z.unknown()) } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/rankings/summary',
		summary: '#171 — Per-keyword ranking snapshot with 1d / 7d position deltas',
		description:
			'One row per tracked keyword. Each row carries the current `position`, the immediately previous observation (`previousPosition`), and positions from ~1d and ~7d ago for delta computation. `positionChange*` follow SEO convention: negative = improvement (e.g. 10 → 5 is delta -5), positive = worsening. Deltas are `null` when no comparison observation exists in the window (typical for keywords tracked < 7d). Use this for external integrations that need to detect rank movements without folding raw observations client-side.',
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Project rankings with deltas',
				content: { 'application/json': { schema: RankTrackingContracts.ProjectRankingsResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/rank-tracking/keywords/{id}/history',
		summary: 'Get observation history for a tracked keyword',
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ id: z.string().uuid() }),
			query: RankTrackingContracts.RankingHistoryQuery,
		},
		responses: {
			200: {
				description: 'History entries',
				content: { 'application/json': { schema: z.array(RankTrackingContracts.RankingHistoryEntryDto) } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/serp-map',
		summary: 'SERP Map — latest top-N per tracked keyword with own/competitor/other classification',
		description:
			"Returns the latest snapshot per (phrase, country, language, device) tuple from the rolling 7-day window, with each row classified against the project's tracked domains and registered competitors. Powers the SERP-Map UI tab on /projects/:id/rankings (issue #115).",
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: RankTrackingContracts.SerpMapQuery,
		},
		responses: {
			200: {
				description: 'SERP map rows',
				content: { 'application/json': { schema: RankTrackingContracts.SerpMapResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ranked-keywords',
		summary: 'Ranked keywords — keyword universe of a target domain',
		description:
			"**Required query**: `targetDomain` — fully-qualified domain (e.g. `tracktik.com`). Must match either the project's `primaryDomain`/aliases (`GET /projects/{projectId}` → `domains[]`) or a registered competitor (`GET /projects/{projectId}/competitors`). Returns the most recent snapshot of all keywords for which the target domain ranks on Google, sourced from DataForSEO Labs `ranked_keywords/live` (issue #127). Optional filters: `minVolume` to drop low-volume tail; `limit` to cap row count (default 500, max 1000). Snapshots are typically refreshed monthly via the auto-schedule, so the same response is served between snapshots. **Coverage caveat**: today only the US/en-US locale is wired by default; ES/MX/FR competitors may return empty until per-locale schedules are configured (#181).",
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: RankTrackingContracts.RankedKeywordsQuery,
		},
		responses: {
			200: {
				description: 'Ranked keywords for the target domain',
				content: { 'application/json': { schema: RankTrackingContracts.RankedKeywordsResponse } },
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/keyword-gaps',
		summary: 'Competitor keyword gaps — keywords competitor ranks for that we do not',
		description:
			'**Required query**: `ourDomain` and `competitorDomain`, both fully-qualified. `ourDomain` must be one of the project\'s tracked domains (`GET /projects/{projectId}` → `domains[]`); `competitorDomain` must be a registered competitor (`GET /projects/{projectId}/competitors`). Returns the latest snapshot of keyword gaps between the two — keywords where the competitor ranks in Google top-100 and we either do not, or rank worse. Sourced from DataForSEO Labs `domain_intersection/live` (issue #128). Output is sorted by ROI score `(volume × cpc) / (kd + 1)` DESC so the highest-leverage "fagocitar" candidates surface first. Optional filters: `minVolume` to drop the long tail, `limit` to cap row count (default 500, max 1000).',
		tags: ['competitor-intelligence'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: CompetitorIntelligenceContracts.KeywordGapsQuery,
		},
		responses: {
			200: {
				description: 'Keyword gaps for the (ourDomain, competitorDomain) pair',
				content: {
					'application/json': { schema: CompetitorIntelligenceContracts.KeywordGapsResponse },
				},
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/competitor-page-audits',
		summary: 'Latest on-page audits for a competitor (issue #131)',
		description:
			'Returns competitor URL audits sourced from DataForSEO `on_page/instant_pages`. The endpoint manifest carries an ACL polymorphic on `systemParams.scope`: when a `JobDefinition` is registered with `scope: "competitor"`, the ACL emits ONE row per fetch into the `competitor_page_audits` hypertable; other scopes (`"own"`, absent) are ignored by this BC and a future web-performance binding can attach for own-domain audits without restructuring the manifest entry.\n\nThe table is "fat" by design — every metric column is nullable so partial fetches still produce a row, and the `raw_payloads` row holds the full DataForSEO response so the ACL is re-runnable for backfills if columns are added later.\n\n- Without `url`: returns one row per audited URL within the competitor (the latest audit for each), ordered by `observedAt` DESC.\n- With `url`: returns the single most recent audit for that exact URL.\n\nAuto-registration of competitor URLs from `ranked_keywords` top-N is OUT OF SCOPE today; an operator schedules each URL manually with `systemParams: { scope: "competitor", competitorDomain, projectId, url }`.',
		tags: ['competitor-intelligence'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: CompetitorIntelligenceContracts.CompetitorPageAuditsQuery,
		},
		responses: {
			200: {
				description: 'Latest on-page audit snapshot(s) for the competitor',
				content: {
					'application/json': { schema: CompetitorIntelligenceContracts.CompetitorPageAuditsResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/serp-map/suggestions',
		summary: 'SERP-derived competitor suggestions (external domains in top-10)',
		description:
			"Lists external domains (not tracked, not registered competitors) appearing in the project's SERP top-10 for ≥ minDistinctKeywords distinct keywords within the rolling window. Computed dynamically from serp_observations so adding a competitor immediately removes it from this list.",
		tags: ['rank-tracking'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: RankTrackingContracts.SerpCompetitorSuggestionsQuery,
		},
		responses: {
			200: {
				description: 'Competitor suggestions',
				content: {
					'application/json': { schema: RankTrackingContracts.SerpCompetitorSuggestionsResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	// ---- search-console-insights ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/gsc/properties',
		summary: 'Link a GSC property (URL-prefix or domain) to a project',
		tags: ['search-console-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			body: {
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.LinkGscPropertyRequest } },
			},
		},
		responses: {
			201: {
				description: 'GSC property id',
				content: { 'application/json': { schema: z.object({ gscPropertyId: z.string().uuid() }) } },
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/gsc/projects/{projectId}/properties',
		summary: 'List GSC properties linked to a project',
		tags: ['search-console-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Properties',
				content: { 'application/json': { schema: z.array(SearchConsoleInsightsContracts.GscPropertyDto) } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/gsc/properties/{id}/performance',
		summary: 'Query GSC performance rows for a linked property',
		tags: ['search-console-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ id: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.GscPerformanceQuery,
		},
		responses: {
			200: {
				description: 'Performance rows',
				content: {
					'application/json': {
						schema: z.array(SearchConsoleInsightsContracts.GscPerformancePointDto),
					},
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	// ---- decision-cockpit (issue #117 Sprint 1) ----

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/ctr-anomalies',
		summary: 'CTR Anomaly Detector — keywords with ≥N impressions, 0 clicks, position ≤ 30',
		description:
			'Surface keywords ranking but not earning clicks (broken snippet, AI Overviews capture, canonical drift). MVP threshold: ≥50 impressions, position ≤ 30 over the rolling window (default 28d).',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.CtrAnomaliesQuery,
		},
		responses: {
			200: {
				description: 'Anomaly rows sorted by impression volume',
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.CtrAnomaliesResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/lost-opportunity',
		summary: 'Lost Opportunity Score — projected click gain per keyword if it reached top-3',
		description:
			'Score per keyword: `lostClicks = impressions × (CTR_target - CTR_current)`. CPC factor (issue #117) deferred until DataForSEO keyword-volume table lands as a sub-issue; MVP returns clicks.',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.LostOpportunityQuery,
		},
		responses: {
			200: {
				description: 'Top opportunities sorted by lost clicks',
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.LostOpportunityResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/quick-win-roi',
		summary: 'Quick-Win ROI — keywords #11-#30 sorted by projected gain × proximity to first page',
		description:
			'For each keyword currently in positions 11-30, projects click gain at #10 and weights by inverse position. CR factor (issue #117) deferred until GA4 conversion-per-keyword join lands.',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.QuickWinRoiQuery,
		},
		responses: {
			200: {
				description: 'Quick-win rows sorted by ROI score',
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.QuickWinRoiResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/competitor-activity',
		summary: 'Competitor Activity Radar — Wayback CDX snapshot deltas per competitor',
		description:
			'For each registered competitor, returns the latest Wayback snapshot count plus week-over-week deltas. Activity score is normalised 0-100 across the project so the cockpit can render a comparable bar (issue #117 Sprint 2). Backlinks signal dropped in the #179 follow-up — DataForSEO Backlinks API is a paid subscription and the wayback delta captures the same "competitor is shipping" intent at zero cost.',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: ProjectManagementContracts.CompetitorActivityQuery,
		},
		responses: {
			200: {
				description: 'Competitor activity rows sorted by activity score',
				content: { 'application/json': { schema: ProjectManagementContracts.CompetitorActivityResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/search-demand-trend',
		summary: 'Search Demand Trend — monthly search volume across the project keyword universe',
		description:
			'One bucket per UTC month over the trailing window (default 13 months for YoY). Sums `search_volume` across the most recent snapshot of every (target_domain, keyword) pair in the bucket, so demand is not double-counted on weekly re-ingests. Used by the Decision Cockpit Search Demand Trend widget (issue #117 Sprint 4).',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: RankTrackingContracts.SearchDemandTrendQuery,
		},
		responses: {
			200: {
				description: 'Monthly demand series + latest/previous totals + WoW delta',
				content: { 'application/json': { schema: RankTrackingContracts.SearchDemandTrendResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/forecast-90d',
		summary: 'Forecast 90d — Holt-Winters projection of GSC clicks/impressions',
		description:
			'Returns observed daily clicks/impressions for the trailing `historyDays` plus a `forecastDays`-long forward projection fitted with Holt-Winters double-exponential smoothing (additive trend, no seasonality). Each point is tagged `observed` or `forecast`. Issue #117 Sprint 4.',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.ClicksForecastQuery,
		},
		responses: {
			200: {
				description: 'Observed history + Holt-Winters forward projection + summed deltas',
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.ClicksForecastResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/cockpit/brand-decay',
		summary: 'Brand vs No-Brand decay — WoW comparison + alert flag',
		description:
			'Splits GSC clicks into branded vs non-branded for the latest two ISO weeks. Branded classification is heuristic (project name + domain root tokens). Alert fires when non-branded clicks dropped ≥ dropAlertPct WoW (default 20%).',
		tags: ['decision-cockpit'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: SearchConsoleInsightsContracts.BrandDecayQuery,
		},
		responses: {
			200: {
				description: 'Branded + non-branded buckets with WoW deltas',
				content: { 'application/json': { schema: SearchConsoleInsightsContracts.BrandDecayResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	// ---- ai-search-insights ----

	registry.registerPath({
		method: 'post',
		path: '/api/v1/projects/{projectId}/brand-prompts',
		summary: 'Register a new BrandPrompt to monitor across LLM-search providers',
		description:
			'Creates a BrandPrompt and fans out one daily JobDefinition per (LocationLanguage × connected AI provider) automatically. Requires the org to have at least one LLM provider credential connected.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			body: {
				content: {
					'application/json': { schema: AiSearchInsightsContracts.RegisterBrandPromptRequest },
				},
			},
		},
		responses: {
			201: {
				description: 'BrandPrompt created',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.RegisterBrandPromptResponse },
				},
			},
			...errorResponses([400, 401, 403, 404, 409]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/brand-prompts',
		summary: 'List BrandPrompts registered for a project',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'BrandPrompts',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.ListBrandPromptsResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/brand-prompts/{promptId}',
		summary: 'Get a single BrandPrompt by id',
		description:
			'Returns the same DTO that appears inside `items[]` of the list endpoint. Use for SDK consumers that need to drill into a single prompt without filtering the list client-side.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid(), promptId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'BrandPrompt',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.BrandPromptDtoSchema },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'patch',
		path: '/api/v1/projects/{projectId}/brand-prompts/{promptId}',
		summary: 'Pause or resume a BrandPrompt',
		description:
			'Pausing suspends the daily fan-out without deleting the prompt or its history. Resuming reactivates it.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid(), promptId: z.string().uuid() }),
			body: {
				content: {
					'application/json': { schema: AiSearchInsightsContracts.PauseBrandPromptRequest },
				},
			},
		},
		responses: {
			200: {
				description: 'Updated',
				content: {
					'application/json': {
						schema: z.object({
							brandPromptId: z.string().uuid(),
							pausedAt: z.string().datetime().nullable(),
						}),
					},
				},
			},
			...errorResponses([400, 401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'delete',
		path: '/api/v1/projects/{projectId}/brand-prompts/{promptId}',
		summary: 'Delete a BrandPrompt',
		description:
			'Removes the prompt and cancels future scheduled fetches. Historical LlmAnswers are kept so the dashboards can still surface past data.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid(), promptId: z.string().uuid() }) },
		responses: {
			204: { description: 'Deleted' },
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/brand-prompts/{promptId}/answers',
		summary: 'List LLM answers captured for a specific BrandPrompt',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid(), promptId: z.string().uuid() }),
			query: AiSearchInsightsContracts.ListLlmAnswersQuery,
		},
		responses: {
			200: {
				description: 'Captured answers (paginated, latest first)',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.ListLlmAnswersResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/answers',
		summary: 'List captured LLM answers across all prompts in a project',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.ListLlmAnswersQuery,
		},
		responses: {
			200: {
				description: 'Captured answers (paginated, latest first)',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.ListLlmAnswersResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/presence',
		summary: 'AI Brand Radar — headline metrics for the project home card',
		description:
			'Mention rate, citation rate, average own position, competitor mention count over a configurable window (default last 7 days).',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.AiSearchPresenceQuery,
		},
		responses: {
			200: {
				description: 'Presence summary',
				content: { 'application/json': { schema: AiSearchInsightsContracts.AiSearchPresenceResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/sov',
		summary: 'AI Brand Radar — share-of-voice grid (per provider × locale × brand)',
		description:
			'One row per (provider, country, language, brand) within the window. UI pivots client-side to render the matrix and pick the top brands per locale.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.AiSearchSovQuery,
		},
		responses: {
			200: {
				description: 'SoV rows',
				content: { 'application/json': { schema: AiSearchInsightsContracts.AiSearchSovResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/citations',
		summary: 'AI Brand Radar — citations history (URLs cited by LLMs)',
		description:
			'Top-200 cited URLs in the window, grouped by URL with the providers that cited it, total count, and first/last seen timestamps. `onlyOwnDomains=true` restricts to URLs the project owns.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.AiSearchCitationsQuery,
		},
		responses: {
			200: {
				description: 'Citation rows',
				content: { 'application/json': { schema: AiSearchInsightsContracts.AiSearchCitationsResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/matrix',
		summary: 'AI Brand Radar — competitive matrix (provider × locale × brand)',
		description:
			'Flat list of cells the UI pivots into a heatmap. Brands with zero mentions are not present in the response — the UI fills them as 0% cells so the heatmap stays dense.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.CompetitiveMatrixQuery,
		},
		responses: {
			200: {
				description: 'Matrix cells',
				content: { 'application/json': { schema: AiSearchInsightsContracts.CompetitiveMatrixResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/alerts',
		summary: 'AI Brand Radar — active regression alerts (computed on-the-fly)',
		description:
			'BrandLostCitation = own URL stops being cited after a ≥3-day streak. BrandSoVDropped = ≥20% week-over-week drop in own mention rate per (provider × locale). CompetitorOvertook = a competitor brand has a better avg position than ours. ProviderStalled = an AI provider the project schedules has saved no answer for 48h (or its longest gap between runs + 24h when it runs less than daily) — e.g. out of credit and auto-paused; `country`/`language` are empty because it is provider-wide.',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: { params: z.object({ projectId: z.string().uuid() }) },
		responses: {
			200: {
				description: 'Active alerts (sorted critical → warning → info)',
				content: { 'application/json': { schema: AiSearchInsightsContracts.AiSearchAlertsResponse } },
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/ai-search/sov-daily',
		summary: 'AI Brand Radar — project-wide daily SoV curve (cockpit sparkline)',
		description:
			'Aggregates own-brand mention rate across every BrandPrompt and capture in the window, returning one point per day. Powers the Decision Cockpit AI SoV sparkline (issue #117 Sprint 2).',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid() }),
			query: AiSearchInsightsContracts.AiSearchSovDailyQuery,
		},
		responses: {
			200: {
				description: 'Daily points (one per day in the window)',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.AiSearchSovDailyResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/api/v1/projects/{projectId}/brand-prompts/{promptId}/sov-daily',
		summary: 'AI Brand Radar — daily SoV curve for a single BrandPrompt (sparkline data)',
		tags: ['ai-search-insights'],
		security: [{ [ApiTokenAuthHeader]: [] }],
		request: {
			params: z.object({ projectId: z.string().uuid(), promptId: z.string().uuid() }),
			query: AiSearchInsightsContracts.AiSearchSovDailyQuery,
		},
		responses: {
			200: {
				description: 'Daily points (one per day in the window)',
				content: {
					'application/json': { schema: AiSearchInsightsContracts.AiSearchSovDailyResponse },
				},
			},
			...errorResponses([401, 403, 404]),
		},
	});

	// ---- health ----

	registry.registerPath({
		method: 'get',
		path: '/healthz',
		summary: 'Liveness probe',
		tags: ['health'],
		responses: {
			200: {
				description: 'OK',
				content: { 'application/json': { schema: z.object({ status: z.literal('ok') }) } },
			},
		},
	});

	registry.registerPath({
		method: 'get',
		path: '/readyz',
		summary: 'Readiness probe (verifies database connection)',
		tags: ['health'],
		responses: {
			200: {
				description: 'Ready',
				content: {
					'application/json': {
						schema: z.object({
							status: z.enum(['ok', 'degraded']),
							checks: z.record(z.string(), z.enum(['ok', 'failing'])),
						}),
					},
				},
			},
		},
	});

	const generator = new OpenApiGeneratorV3(registry.definitions);
	return generator.generateDocument({
		openapi: '3.0.3',
		info: {
			title: 'RankPulse API',
			version: '0.1.0',
			description:
				'Open-source self-hosted SEO intelligence platform — REST API for projects, providers, metrics, alerts and reporting.',
		},
		servers: [{ url: '/' }],
	});
}

const PROBLEM_DESCRIPTIONS: Record<number, string> = {
	400: 'Bad Request',
	401: 'Unauthorized',
	403: 'Forbidden',
	404: 'Not Found',
	409: 'Conflict',
};
