import { env } from "cloudflare:workers";
import { lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  oauthAccessToken,
  oauthClientAssertion,
  oauthRefreshToken,
  session,
  verification,
} from "./db/schema";

/**
 * Deletes expired sessions (with their IP address and user agent), sign-in
 * codes, and MCP OAuth tokens and client assertions. Better Auth only drops an
 * expired session when its own cookie comes back, so abandoned ones would
 * otherwise stay forever. Run daily by the Cron Trigger in
 * cloudflare.config.ts.
 */
export const deleteExpiredAuthRows = async () => {
  const db = drizzle(env.DB);
  const now = new Date();
  const [sessions, codes, access, refresh, assertions] = await db.batch([
    db.delete(session).where(lt(session.expiresAt, now)),
    db.delete(verification).where(lt(verification.expiresAt, now)),
    db.delete(oauthAccessToken).where(lt(oauthAccessToken.expiresAt, now)),
    db.delete(oauthRefreshToken).where(lt(oauthRefreshToken.expiresAt, now)),
    db
      .delete(oauthClientAssertion)
      .where(lt(oauthClientAssertion.expiresAt, now)),
  ]);
  console.info(
    `Cleanup: ${sessions.meta.changes} expired sessions, ${codes.meta.changes} expired codes, ${access.meta.changes + refresh.meta.changes} expired OAuth tokens, ${assertions.meta.changes} expired client assertions`
  );
};
