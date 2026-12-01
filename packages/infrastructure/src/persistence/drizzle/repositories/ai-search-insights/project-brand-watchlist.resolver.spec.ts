import { describe, expect, it } from 'vitest';
import { buildBrandWatchlist } from './project-brand-watchlist.resolver.js';

describe('buildBrandWatchlist', () => {
	it('names the own brand after the project, not after the market satellite domain', () => {
		const [own] = buildBrandWatchlist({
			projectName: 'PatrolTech EN',
			primaryDomain: 'guardtour.app',
			extraDomains: ['patroltech.online', 'guardtour.app'],
			competitors: [],
		});

		expect(own?.toJSON()).toEqual({
			name: 'PatrolTech',
			aliases: ['Guardtour', 'Patroltech'],
			ownDomains: ['guardtour.app', 'patroltech.online'],
			isOwnBrand: true,
		});
	});

	it('falls back to the primary domain when the project name is only a market code', () => {
		const [own] = buildBrandWatchlist({
			projectName: 'ES',
			primaryDomain: 'deamap.es',
			extraDomains: [],
			competitors: [],
		});
		expect(own?.name).toBe('Deamap');
	});

	it('keeps competitor labels as the brand and adds the domain-derived alias', () => {
		const [, competitor] = buildBrandWatchlist({
			projectName: 'PatrolTech ES',
			primaryDomain: 'patroltech.online',
			extraDomains: [],
			competitors: [{ domain: 'trackforce.com', label: 'Trackforce Valiant' }],
		});
		expect(competitor?.toJSON()).toEqual({
			name: 'Trackforce Valiant',
			aliases: ['Trackforce'],
			ownDomains: ['trackforce.com'],
			isOwnBrand: false,
		});
	});
});
