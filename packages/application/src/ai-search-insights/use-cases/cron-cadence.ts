const DAY_HOURS = 24;

/**
 * Longest wait, in hours, between two runs of a 5-field cron, at day
 * resolution: daily (or more often) → 24, `* * 1,4` (Mon/Thu) → 96,
 * day-of-month set (monthly) → 31 days.
 *
 * ponytail: only the day-of-week list/range form is parsed precisely; any
 * other unusual day field is treated as weekly, which errs towards fewer
 * false "stalled" alerts. Swap in a cron parser if schedules get exotic.
 */
export const maxHoursBetweenRuns = (cron: string): number => {
	const [, , dayOfMonth = '*', , dayOfWeek = '*'] = cron.trim().split(/\s+/);
	if (dayOfMonth !== '*' && dayOfMonth !== '?') return 31 * DAY_HOURS;
	if (dayOfWeek === '*' || dayOfWeek === '?') return DAY_HOURS;

	const days = daysOfWeek(dayOfWeek);
	if (days === null) return 7 * DAY_HOURS;
	const sorted = [...days].sort((a, b) => a - b);
	const gaps = sorted.map((d, i) => ((sorted[(i + 1) % sorted.length] ?? d) - d + 7) % 7 || 7);
	return Math.max(...gaps) * DAY_HOURS;
};

const daysOfWeek = (field: string): Set<number> | null => {
	const days = new Set<number>();
	for (const part of field.split(',')) {
		const range = /^(\d)(?:-(\d))?$/.exec(part);
		if (!range) return null;
		const from = Number(range[1]);
		const to = Number(range[2] ?? range[1]);
		for (let d = from; d <= to; d++) days.add(d % 7);
	}
	return days.size > 0 ? days : null;
};
