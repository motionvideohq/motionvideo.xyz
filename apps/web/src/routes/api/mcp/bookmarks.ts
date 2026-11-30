import { requireMcpAuth } from "@better-auth/mcp";
import { createFileRoute } from "@tanstack/react-router";

import { DEFAULT_LOCALE, localizedPath } from "@/constants/locales";
import { MCP_RESOURCE, MCP_SCOPE } from "@/constants/oauth";
import { videoPath } from "@/constants/routes";
import { absoluteUrl } from "@/constants/url";
import { findBookmarkItem, isBookmarkItemKind } from "@/lib/bookmark-catalog";
import { getAuth } from "@/server/auth";
import { defaultBoardItems } from "@/server/boards";

// The MCP server's `list-bookmarks` tool reads through here with the access
// token Better Auth issued for it; `sub` is the user id. Bookmarks are the
// default "Saved" board, in board order. The tool's contract covers gallery
// videos and directory entries; other kinds and items removed from the
// catalogs are not returned.
const handleBookmarks = (request: Request) =>
  requireMcpAuth(
    getAuth(),
    async (_request, claims) => {
      if (!claims.sub) {
        return Response.json({ error: "missing_subject" }, { status: 401 });
      }
      const rows = await defaultBoardItems(claims.sub);
      const items = rows.flatMap((row) => {
        const item = isBookmarkItemKind(row.kind)
          ? findBookmarkItem(row.kind, row.id)
          : undefined;
        if (!item) {
          return [];
        }
        return [
          item.kind === "video"
            ? {
                creator: `@${item.video.handle}`,
                description: item.video.description,
                id: item.video.slug,
                kind: item.kind,
                title: item.video.title,
                url: absoluteUrl(
                  localizedPath(videoPath(item.video.slug), DEFAULT_LOCALE)
                ),
              }
            : {
                category: item.entry.category,
                description: item.entry.description,
                id: item.entry.id,
                kind: item.kind,
                title: item.entry.name,
                url: item.entry.url,
              },
        ];
      });
      return Response.json({ bookmarks: items });
    },
    { requiredScopes: [MCP_SCOPE], resource: MCP_RESOURCE }
  )(request);

export const Route = createFileRoute("/api/mcp/bookmarks")({
  server: {
    handlers: {
      GET: ({ request }) => handleBookmarks(request),
    },
  },
});
