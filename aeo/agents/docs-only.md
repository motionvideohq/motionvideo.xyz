I've finished reading the docs and checked one real catalog response. Nothing was installed. Below is the plan for the test runner to execute.

## Sources fetched

- `https://motionvideo.xyz/docs`
- `https://motionvideo.xyz/docs/mcp`
- `https://motionvideo.xyz/docs/api`
- `https://motionvideo.xyz/docs/skill`
- `https://motionvideo.xyz/skill.md` (the docs home page sends you here for setup)
- `https://motionvideo.xyz/openapi.json`
- The public facets endpoint
- The GitHub repo that `/docs/mcp` links to

## Minimum auth: none

- **The task needs no account.** Searching and getting a video's prompt only use the catalog tools (`search-videos`, `get-video`), and those work without signing in. The public REST API also needs no key.
- **No API keys or environment variables exist for users.** The only variable mentioned is `MOTIONVIDEO_SITE_URL`, and it's for local development of the server.
- **What sign-in unlocks:** a free account (OAuth through `/mcp`) adds resources, the `remix-video` prompt, bookmarks and `my-featured`. A Pro or Business plan adds `search-moves` and `get-move-prompt`. The skill pack needs Pro plus an invite to a private GitHub repo. None of these are needed here.

## Setup in a fresh project

Pick one option. Option A is the smallest and is the one I recommend.

```bash
mkdir mv-test && cd mv-test

# Option A — MCP server only (command from the GitHub README, not the docs site)
claude mcp add --transport http motionvideo https://mcp.motionvideo.xyz/mcp

# Option B — plugin (from skill.md)
claude plugin marketplace add motionvideohq/motionvideo-mcp
# then inside Claude Code: /plugin install motionvideo
# (the README writes it as: claude plugin install motionvideo@motionvideo)
```

Run `claude mcp list` to check the server registered. Leave auth on OAuth (don't choose "No auth"). You don't need to sign in.

## Tool calls (MCP)

1. `search-videos` with `{"category": "product-ui", "limit": 5}`
   - Optional: add `"type": "prompt"`.
   - Pick a result where `promptShared` is true and note its `slug`. Slugs look like `handle-abc123`.
2. `get-video` with `{"slug": "<slug from step 1>"}`
   - The original prompt is in the `prompt` field. The response also has model, stack and media.

## Same thing over REST (no MCP)

```bash
curl -s 'https://motionvideo.xyz/api/catalog/search?category=product-ui&limit=5'
curl -s 'https://motionvideo.xyz/api/catalog/videos/<slug>'   # read .prompt
```

The `product-ui` category comes from the OpenAPI spec and is confirmed by the live facets endpoint, which lists it with 211 videos.

## Ambiguities in the docs

1. **No single Claude Code command in the docs.** `/docs/mcp` gives only the server URL and `claude --plugin-dir ./plugins/motionvideo`, which needs a local clone. `skill.md` gives the marketplace route. `claude mcp add` appears only in the GitHub README.
2. **Plugin install name is unclear.** The docs say `/plugin install motionvideo`, the README says `motionvideo@motionvideo`, and the marketplace name `motionvideo` is inferred because the manifest isn't shown. It's also not stated that the plugin sets up the MCP server, or whether its skill is free (the paid skill pack is a separate private repo).
3. **Tool names differ.** `/docs/mcp` uses `browse-directory` and `list-categories`. The README uses `search-directory` and `list-filters`. The two tools this task needs, `search-videos` and `get-video`, have the same names in both.
4. **The MCP `category` value isn't documented.** `/docs/mcp` doesn't list valid values. `product-ui` comes from the REST spec and should be the same, but if it's rejected, call `list-categories` first.
5. **Some videos may have no prompt.** `prompt` only appears when the creator shared it, and search results never include it, so check `promptShared` before calling `get-video`.
6. **"Free" is used loosely.** The tool table on `/docs/mcp` says catalog tools need no sign-in, but some pages lump resources and `remix-video` in with the free features even though they need a free account.
7. **Freshness and limits.** The MCP server caches data for 10 minutes and the REST responses can be up to an hour old, so results may differ slightly. No rate limits are documented anywhere.
