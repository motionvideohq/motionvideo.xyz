// Release brief usage: how many briefs an account asked for this month, per
// front door. Display only; no quota reads it. No `@/` imports: drizzle-kit
// loads this file through src/server/db/kit-schema.ts.

/**
 * Where a brief was asked for: the MCP's `brief-motion-video` tool, a
 * `/api/pro` call (personal tokens, CI), or the kit editor's "Try a brief".
 */
export const BRIEF_SOURCES = ["mcp", "token", "editor"] as const;
export type BriefSource = (typeof BRIEF_SOURCES)[number];

/** One month's briefs per source. */
export type BriefUsage = Record<BriefSource, number> & {
  /** `YYYY-MM`, UTC. */
  month: string;
  total: number;
};

/** The UTC month `date` falls in, as `YYYY-MM`. */
export const usageMonth = (date: Date) => date.toISOString().slice(0, 7);

/** A month's usage from its stored rows; sources without a row count 0. */
export const briefUsageFrom = (
  month: string,
  rows: readonly { source: BriefSource; count: number }[]
): BriefUsage => {
  const usage: BriefUsage = { month, mcp: 0, token: 0, editor: 0, total: 0 };
  for (const row of rows) {
    usage[row.source] += row.count;
    usage.total += row.count;
  }
  return usage;
};
