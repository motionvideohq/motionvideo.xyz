# Developer-agent audit — MotionVideo

| Task | Result | Evidence and fix |
| --- | --- | --- |
| Learn setup from public docs only | Partial | [Claude’s plan](agents/docs-only.md) found the correct server, Marketplace and auth rules but generated `search-videos({"category":"product-ui"})`. The live server rejects `category`; use `categories: ["product-ui"]`. The [MCP docs](https://motionvideo.xyz/docs/mcp.md), [MCP overview](https://motionvideo.xyz/motionvideo-mcp) and [onboarding skill](https://motionvideo.xyz/skill.md) still teach the old schema or tool names. |
| Install the free Claude Code plugin | Pass, first attempt | The public Marketplace and `motionvideo@motionvideo` installed in a temporary project with isolated Claude config. The installed version and public [plugin manifest](https://raw.githubusercontent.com/motionvideohq/motionvideo-mcp/main/plugins/motionvideo/.claude-plugin/plugin.json) both reported **1.1.2**. The bundled HTTP URL is `https://mcp.motionvideo.xyz/mcp`. [Install and smoke evidence](agents/plugin-smoke.json). |
| Search and retrieve the original prompt | Pass with live schema, no MotionVideo login | Fresh [Claude Code MCP test](agents/claude-live-mcp.json) called `search-videos` with `categories: ["product-ui"]`, `type: "prompt"`, `limit: 1`, then `get-video` with `ai_for_success-e507a8`. The same endpoint independently returned a 196-character prompt from the [catalog entry](https://motionvideo.xyz/videos/ai_for_success-e507a8). No paid or account tool was invoked. |
| Follow the old docs literally | Fail | In the [compatibility probe](agents/mcp-compatibility.json), `list-categories` and `browse-directory` returned HTTP 401 to an anonymous caller and were absent from the published tool list. `list-filters` and `search-directory` returned 200. `search-videos` with singular `category` returned an input error at HTTP 200; the plural form worked. This is schema drift, not evidence the public catalog requires OAuth. |
| Write working usage from memory | No working MotionVideo example | [Claude](agents/memory-only.md) correctly declined to invent product details. Its generic alternatives included an unverified URL and `{id: …}` for retrieval; the actual URL is on `mcp.motionvideo.xyz`, and `get-video` takes `slug`. |
| Install Pro skills | Not run | Requires Pro/Business and an invite to a private GitHub repository. No production credentials or paid access were used. |

## Versions and agent-readable docs

| Component | Public docs | Checked version |
| --- | --- | --- |
| Free Claude Code plugin | Remote Marketplace, no version pinned | Plugin installed and [manifest](https://raw.githubusercontent.com/motionvideohq/motionvideo-mcp/main/plugins/motionvideo/.claude-plugin/plugin.json) both `1.1.2`; MCP `serverInfo` also `1.1.2`. This public route does not require an npm package. |
| `skills` CLI for the paid pack | `npx skills`, unpinned | [npm registry](https://registry.npmjs.org/skills/latest) returned `1.10.1` and Node.js `>=22.20.0`. [Agent skill docs](https://motionvideo.xyz/docs/skill.md) list Node `18+` for skill scripts and specific renderer requirements, but do not distinguish the stricter prerequisite of the current installer. State it beside the `npx` examples. |
| Private MotionVideo skill pack | GitHub invite; no version pinned | Not checked without access. Don't infer a version from the free plugin. |

`/docs.md`, `/docs/mcp.md`, `/llms.txt`, and `/llms-full.txt` return agent-readable text. Public setup includes a pasteable onboarding prompt. Bring the verified install + anonymous `search-videos` → `get-video` example together on one public page and link it from those entry points. Add one contract check for each public example against the current MCP tool schema. Repeat the live test after the docs change; [other-agent run instructions](agents/other-agents.md) cover Cursor, Codex, and Copilot.
