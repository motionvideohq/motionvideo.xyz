# Setting up MotionVideo in Claude Code: what I know and what I don't

I don't have reliable knowledge of MotionVideo (motionvideo.xyz). I can't confirm whether it offers an MCP server, a REST API, or an npm package. I also don't know its endpoint URL, tool names, argument schemas, auth method, or package version. Any specific values I gave for those would be invented, so below I separate the parts I'm confident about (Claude Code's own setup) from the parts that need MotionVideo's documentation.

## What I'm confident about: the Claude Code side

If MotionVideo provides a remote MCP server, the setup in a fresh project looks like this:

```bash
mkdir motionvideo-test && cd motionvideo-test

# Add a remote HTTP MCP server, scoped to this project (writes .mcp.json)
claude mcp add --transport http --scope project motionvideo <MOTIONVIDEO_MCP_URL>

# If they use an API key instead of OAuth:
claude mcp add --transport http --scope project motionvideo <MOTIONVIDEO_MCP_URL> \
  --header "Authorization: Bearer $MOTIONVIDEO_API_KEY"

# If they ship a local stdio server via npm instead:
claude mcp add --scope project motionvideo -- npx -y <PACKAGE_NAME>@<VERSION>

# Verify
claude mcp list
claude mcp get motionvideo
```

Then inside Claude Code:

```
/mcp
```

That command shows connection status. If the server uses OAuth, it is also where you complete login in the browser.

Once connected, the tools appear as `mcp__motionvideo__<tool_name>`. You can list them through `/mcp` and look at their schemas before calling anything.

## What I'm unsure about: the MotionVideo side

| Item | Status |
| --- | --- |
| Whether an MCP server exists at all, or only a web app or REST API | Unknown |
| Endpoint URL (e.g. something like `https://motionvideo.xyz/mcp`) | Unknown, a guess at best |
| Transport (`http` vs `sse` vs stdio/npm) | Unknown |
| Auth: OAuth via `/mcp`, API key header, or none for public catalog | Unknown |
| npm package name and pinned version | Unknown |
| Tool names for catalog search and fetching a video | Unknown. Plausible names would be something like `search_videos` or `list_catalog` plus `get_video`, but that is speculation |
| Whether "original prompt" is exposed: a `prompt` field on a video object, a separate tool, or not public at all | Unknown |

## Intended workflow once the real names are known

1. Run `/mcp` and read the actual tool list and input schemas.
2. Call the catalog search or list tool with a small limit, for example `{ "query": "...", "limit": 1 }`, and note the returned video ID.
3. Call the get-video or details tool with `{ "id": "<video_id>" }` and check the response for a prompt field.

## Next steps

To give you exact, verified commands, I'd need one of these:

- permission to look up MotionVideo's docs, or
- the docs or setup snippet pasted here.

Do you want me to search?
