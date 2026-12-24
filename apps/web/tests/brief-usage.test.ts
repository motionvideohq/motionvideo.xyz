/// <reference types="node" />
// Run: pnpm --filter @motionvideo/web test
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { briefUsageFrom, usageMonth } from "../src/lib/brief-usage.ts";

describe("usageMonth", () => {
  it("is the UTC month as YYYY-MM", () => {
    assert.equal(usageMonth(new Date("2026-12-01T00:00:00.000Z")), "2026-12");
    assert.equal(usageMonth(new Date("2026-11-30T23:59:59.999Z")), "2026-11");
    // Late on the 31st west of UTC is already next month in UTC.
    assert.equal(usageMonth(new Date("2026-12-31T23:30:00-05:00")), "2027-01");
  });
});

describe("briefUsageFrom", () => {
  it("counts missing sources as zero", () => {
    assert.deepEqual(briefUsageFrom("2026-12", []), {
      month: "2026-12",
      mcp: 0,
      token: 0,
      editor: 0,
      total: 0,
    });
  });

  it("totals each source's rows", () => {
    assert.deepEqual(
      briefUsageFrom("2026-12", [
        { source: "mcp", count: 4 },
        { source: "token", count: 30 },
        { source: "editor", count: 2 },
      ]),
      { month: "2026-12", mcp: 4, token: 30, editor: 2, total: 36 }
    );
  });
});
