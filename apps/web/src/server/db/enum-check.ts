import { sql } from "drizzle-orm";
import { check } from "drizzle-orm/sqlite-core";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

/**
 * A CHECK that limits a text column to its `enum` values, which Drizzle on its
 * own enforces only in TypeScript. NULL passes, so nullable columns stay
 * optional.
 */
export const enumCheck = (
  name: string,
  column: SQLiteColumn & { enumValues: readonly string[] }
) => {
  // Literals, not parameters: DDL can't bind. The values come from the schema.
  const values = column.enumValues.map((value) => `'${value}'`).join(", ");
  return check(name, sql`${column} in (${sql.raw(values)})`);
};
