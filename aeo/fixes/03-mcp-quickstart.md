# Find a finished motion video and pull its original prompt

**Action:** Replace drifted public tool names and show one tested anonymous setup-to-result flow.  
**Evidence:** [Public docs diagnosis](../agents.md), [live tool probe](../agents/mcp-compatibility.json), [Claude Code run](../agents/claude-live-mcp.json), [report fix #3](../report.md#ranked-fixes).  
**Target prompts:** p05, p09, p11, p12, p18, p21; branded b03.  
**Destination:** `apps/web/content/docs/mcp.mdx`, `apps/web/content/skill.md`, and the `/motionvideo-mcp` example/tool list and its localized copy. Draft only.

---

MotionVideo’s free catalog MCP lets Claude Code, Cursor, and other MCP clients find motion videos and retrieve the prompts their creators shared. No MotionVideo account or API key is needed for the four read-only catalog tools.

## Connect a client

**Server URL:** `https://mcp.motionvideo.xyz/mcp` · **Transport:** Streamable HTTP.

For Claude Code, connect the server directly from your project directory:

```bash
claude mcp add --transport http motionvideo https://mcp.motionvideo.xyz/mcp
```

Or install the plugin if you also want the free reference and remix workflow skill. Choose one route, not both:

```bash
claude plugin marketplace add motionvideohq/motionvideo-mcp
claude plugin install motionvideo@motionvideo --scope local
```

In Cursor or another MCP client, add the HTTPS URL as a Streamable HTTP server. Leave OAuth discovery enabled for tools that need it. Don’t sign in for the sample below.

## Find a Product UI prompt

Paste this to the agent:

> Use MotionVideo to find one Product UI video with a shared prompt. Open the entry, show me the original prompt, and include the creator and MotionVideo source link. Do not sign in for this task.

The agent calls `search-videos`:

```json
{ "categories": ["product-ui"], "type": "prompt", "limit": 1 }
```

Use the returned `slug` with `get-video`. For the [example returned in the test](https://motionvideo.xyz/videos/ai_for_success-e507a8), that call was:

```json
{ "slug": "ai_for_success-e507a8" }
```

Use the slug from **your** search; catalog results change. The `prompt` field holds the creator’s original when it was shared. If it is absent, use the source as a visual reference rather than inventing a creator prompt. Credit the creator when sharing your adaptation.

For category IDs, models and other filters, call `list-filters` with `{"scope":"videos"}`. To find editors, try `search-directory` with `{"section":"tools","limit":3}`. Both calls are free and need no account.

| Access | Tools |
| --- | --- |
| No MotionVideo account | `list-filters`, `search-videos`, `get-video`, `search-directory` |
| Free MotionVideo sign-in | `list-bookmarks`, `my-featured`, MCP resources, `remix-video` |
| Pro or Business sign-in | `search-moves`, `get-move-prompt` |

If an old chat calls `list-categories` or `browse-directory`, start a new chat or reconnect so the client picks up the current tools. In `search-videos`, use the array `categories`, not `category`. The singular query parameter in the public REST API is not the MCP input.

---

## Maintainer checks before publishing

- Replace the first-party overview demo, tool tables, directory results, argument docs and resource description with the live vocabulary. Keep the historical [changelog](https://motionvideo.xyz/changelog/mcp-search-filters-and-query-api) migration note, not the removed names in runnable examples.
- Re-run the anonymous example and verify yielded slug plus original prompt. Check the directory and filter calls against `tools/list`. Confirm pro and account actions are described as requiring sign-in; do not test those with production credentials.
- Cross-link the quickstart from `/docs.md`, `/skill.md`, and `/llms.txt`. Re-run the same docs-only test and compare the tool arguments it produces.
