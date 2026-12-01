import { AiSearchInsights, type ProjectManagement } from '@rankpulse/domain';
import { eq } from 'drizzle-orm';
import type { DrizzleDatabase } from '../../client.js';
import { competitors, projectDomains, projects } from '../../schema/index.js';

/**
 * Default `BrandWatchlistResolver` adapter. Reads `projects` (own brand),
 * `project_domains` (additional own domains) and `competitors` (tracked
 * competitors) and produces the watchlist the mention extractor consumes.
 */
export class ProjectBrandWatchlistResolver implements AiSearchInsights.BrandWatchlistResolver {
	constructor(private readonly db: DrizzleDatabase) {}

	async resolveForProject(
		projectId: ProjectManagement.ProjectId,
	): Promise<readonly AiSearchInsights.BrandWatchEntry[]> {
		const [projectRows, ownDomainsRows, competitorRows] = await Promise.all([
			this.db.select().from(projects).where(eq(projects.id, projectId)).limit(1),
			this.db.select().from(projectDomains).where(eq(projectDomains.projectId, projectId)),
			this.db.select().from(competitors).where(eq(competitors.projectId, projectId)),
		]);

		const project = projectRows[0];
		if (!project) return [];
		return buildBrandWatchlist({
			projectName: project.name,
			primaryDomain: project.primaryDomain,
			extraDomains: ownDomainsRows.map((r) => r.domain),
			competitors: competitorRows,
		});
	}
}

export interface BrandWatchlistSource {
	readonly projectName: string;
	readonly primaryDomain: string;
	readonly extraDomains: readonly string[];
	readonly competitors: readonly { domain: string; label: string | null }[];
}

/**
 * The own brand is named after the project ("PatrolTech EN" → "PatrolTech"):
 * a market's primary domain is often a satellite site (guardtour.app,
 * controlrondas.com.mx), so naming the brand after it would split one
 * company into a different "brand" per market. Every own domain is still an
 * alias, so "guardtour.app" in an answer counts as the own brand.
 */
export const buildBrandWatchlist = (src: BrandWatchlistSource): AiSearchInsights.BrandWatchEntry[] => {
	const ownDomains = [...new Set([src.primaryDomain, ...src.extraDomains])];
	const ownName = brandNameFromProject(src.projectName) ?? brandNameFromDomain(src.primaryDomain);

	const ownBrand = AiSearchInsights.BrandWatchEntry.create({
		name: ownName,
		aliases: [...new Set(ownDomains.map(brandNameFromDomain))].filter((a) => a !== ownName),
		ownDomains,
		isOwnBrand: true,
	});

	const competitorEntries = src.competitors.map((c) =>
		AiSearchInsights.BrandWatchEntry.create({
			name: c.label && c.label.length > 0 ? c.label : brandNameFromDomain(c.domain),
			aliases: [brandNameFromDomain(c.domain)].filter((a) => a !== c.label),
			ownDomains: [c.domain],
			isOwnBrand: false,
		}),
	);

	return [ownBrand, ...competitorEntries];
};

/**
 * Projects are named "<Brand> <MARKET>" ("PatrolTech EN", "DeaMap ES"): drop
 * the trailing market code. Null when nothing is left.
 */
const brandNameFromProject = (projectName: string): string | null => {
	const words = projectName.trim().split(/\s+/);
	while (words.length > 0 && /^[A-Z]{2}$/.test(words.at(-1) ?? '')) words.pop();
	return words.length > 0 ? words.join(' ') : null;
};

/**
 * Heuristic: take the leftmost label of the domain, drop common subdomain
 * prefixes (`www.`, `app.`), and titlecase. `patroltech.com` → `Patroltech`,
 * `app.example.io` → `Example`, `acme-corp.com` → `Acme-corp`.
 */
const brandNameFromDomain = (domain: string): string => {
	const cleaned = domain
		.toLowerCase()
		.replace(/^https?:\/\//, '')
		.replace(/^(www|app|m)\./, '');
	const head = cleaned.split('.')[0] ?? cleaned;
	if (head.length === 0) return domain;
	return head.charAt(0).toUpperCase() + head.slice(1);
};
