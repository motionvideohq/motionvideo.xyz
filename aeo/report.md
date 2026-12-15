# MotionVideo: OpenAEO audit

## Verdict

Claude did not name, cite, or recommend **motionvideo.xyz in any of 24 discovery answers**. It also missed MotionVideo in all 30 answers across the 10 purchase-intent questions sampled three times. The closest substitute, [24fps](https://24fps.dev/), was first in all three answers about free searchable motion graphics prompts.

The most actionable finding is not a crawler block: the original prompt was missing from the initial HTML on **all four tested video detail pages**. The prompt was available via API and appeared after hydration on the browser-tested example. Fix that before trying to rank more gallery URLs.

## Where you stand

The baseline mention rate was **0/24**. For context, Jam’s published case studies report about 29% for Pikkit, 16.7% of category answers for Faithful Kids, and 0/720 for Home Game. Those are examples from different categories and measurements, not targets or a fair head-to-head.

## Assumptions and method

- **Brand:** MotionVideo at `motionvideo.xyz`. Free, creator-credited AI motion video references and shared prompts; paid prompt/skill library. The user’s coding agent and renderer make the video. Separate products include `motionvideoai.com`, `motionvid.ai`, and Mosaic’s `motion.so`.
- **Buyers:** independent founders, product marketers, motion designers, and design engineers. **Market assumption:** US English; collection did not force a US search location. The technical HTML check received India-localized pricing.
- **Date:** 2026-12-07. **Engine:** Claude (agent + web search), `claude-opus-5-5`, in separate empty directories with custom instructions, memory and MCP disabled. Search ran in 49/49 sessions; a page fetch was attempted in 27/49. This is not the Claude consumer app.
- **Samples:** 24 discovery questions × 1, 5 branded questions × 1, and two additional independent samples each for 10 commercial questions. Branded and repeat answers are excluded from the main scoreboard. OpenAI/ChatGPT, Gemini, Perplexity, Google AI surfaces and Copilot were not sampled.
- [Prompt set](prompts.md) · [Brand and comparator scope](brand.json) · [Raw answers](answers/claude/) · [Scorer output](results.json) · [Reviewed recommendation notes](recommendation-notes.json)

## Scoreboard

**One engine, directional only; one baseline sample per prompt.** A mention is not an endorsement; a citation is a link to the intended brand’s own domain; first place is first positive recommendation in prose. Share of voice counts each positive named choice once per answer, including complement tools and other practical options, not just direct rivals.

| Cohort             | Recommended | Named | Own site cited | First |
| ------------------ | ----------: | ----: | -------------: | ----: |
| All discovery      |        0/24 |  0/24 |           0/24 |  0/24 |
| Category language  |        0/11 |  0/11 |           0/11 |  0/11 |
| Buyer language     |        0/13 |  0/13 |           0/13 |  0/13 |
| Best / category    |         0/6 |   0/6 |            0/6 |   0/6 |
| Persona / use case |         0/4 |   0/4 |            0/4 |   0/4 |
| Alternatives       |         0/4 |   0/4 |            0/4 |   0/4 |
| Head-to-head       |         0/3 |   0/3 |            0/3 |   0/3 |
| Price / value      |         0/3 |   0/3 |            0/3 |   0/3 |
| How-to             |         0/4 |   0/4 |            0/4 |   0/4 |

No measured buyer-vocabulary gap: both cohorts started at zero. The wording still changed what got picked. Compare [p18](answers/claude/p18.md), which led with a prompt library, with [p19](answers/claude/p19.md), which led with a record-and-edit workflow. Put a reference library where it fits in that workflow, rather than claiming to replace it.

| Selected comparator | Recommended answers | First | Share of 168 recommendations |
| --- | --: | --: | --: |
| MotionVideo | 0 | 0 | 0% |
| 24fps | 3 | 2 | 1.8% |
| Product Video Examples | 3 | 0 | 1.8% |
| `showheyohtaki/motion-prompt` | 3 | 1 | 1.8% |
| Refs | 1 | 1 | 0.6% |
| Motionimo | 1 | 1 | 0.6% |
| STEALSHOT | 0 | 0 | 0% |
| oneshotprompts | 0 | 0 | 0% |
| Remotion (renderer) | 8 | 5 | 4.8% |
| HyperFrames (renderer) | 2 | 0 | 1.2% |

See [all counts and shares](results.json) for unlisted resources. Names supplied in alternatives prompts are excluded as recommendations; seeded head-to-heads measure choice among the offered candidates, not organic discovery.

## Why MotionVideo lost

| Reason | Baseline answers | Example |
| --- | --: | --- |
| Not in the running | 24 | [p09](answers/claude/p09.md): recommends a free catalog MCP for the exact job MotionVideo also serves, but never finds MotionVideo. |
| Cited, not picked | 0 | None. |
| Named, not picked | 0 | None. |
| Wrong facts about MotionVideo | 0 | None in discovery; see branded diagnostic for a concrete misidentification. |
| Open ground | 0 | Every answer offered at least one named tool, product, or resource. |

## Who Claude recommended instead

Remotion was the most frequent choice, but it is mainly complementary. **24fps is the closest direct miss**: it offers finished clips, copyable prompts when shared, and a free catalog MCP. Claude also picked Product Video Examples and an open-source prompt repository (`motion-prompt`) in three baseline answers each. Codrops and LottieFiles appeared in three each for hands-on UI examples. Two or more baseline answers also picked AutoAE, SaaSFrame, Advids, Arcade, Behance, CapCut, GSAP, HeyGen, Holdframe, Mobbin, Motion Array, Page Flows, Product Hunt, Rive, Roo, Screen Studio, Speckyboy, and `charlie947/motion-graphics-skills`. These are not all direct rivals. Further alternatives discovered in repeats include Flowjam, Launchscene, FrameThrower, ScrollSnacks, and Mosaic’s Motion. See [reviewed choices](recommendation-notes.json).

## Up for grabs

No answer had zero named options. But [p11](answers/claude/p11.md) found no direct Refs replacement in the baseline or in one repeat, even though it proposed substitutes. [p20](answers/claude/p20.md) changed first pick from Cutsheet to ScrollSnacks; the repeats could not verify that ScrollSnacks met the price or export constraint. There is room for a citable page that shows exactly what a buyer can watch, copy, export, and pay for.

## Engines compared and repeat stability

No cross-engine, Claude app, or country comparison was run. The table below shows only Claude’s independent runs. MotionVideo was neither named nor recommended in any of the three samples per row. One-sample differences between products are noise; p16 also misidentified the named oneshotprompts site in two runs.

| Prompt | MotionVideo recommended | First picks (baseline / repeat 2 / repeat 3) |
| --- | --: | --- |
| p11 Refs alternatives | 0/3 | Launch Gallery / Launchscene / Inspiring Agent MCP |
| p12 STEALSHOT with prompts | 0/3 | Vid2Prompt / Jing Shi / Refs |
| p13 oneshotprompts alternatives | 0/3 | HeyGen / Oneshotted / Motion by Mosaic |
| p14 Motionimo with how-to | 0/3 | Stash / School of Motion / LottieFiles |
| p15 Refs vs STEALSHOT | 0/3 | Refs / Refs / Refs |
| p16 Identify an effect | 0/3 | Motionimo / Motionimo / Motionimo |
| p17 Remotion vs HyperFrames | 0/3 | Remotion / Remotion / HyperFrames |
| p18 Free prompt library | 0/3 | 24fps / 24fps / 24fps |
| p19 Cheapest app announcement | 0/3 | iOS Simulator / Cap / iOS Simulator |
| p20 Launch briefs under $15 | 0/3 | Cutsheet / ScrollSnacks / ScrollSnacks |

To extend the audit, use [the consumer-app paste pack](paste-pack.md). For a fast gap check, repeat the five listed prompts in the Claude consumer app and in a second country; keep them out of the baseline. Two engines × 20 prompts takes about an hour by hand before repeats.

## Wrong facts about MotionVideo

- [b05](answers/claude/b05.md) recommended Mosaic's unrelated `motion.so` and discussed a different MotionVideo AI. It never evaluated `motionvideo.xyz`. State the domain and “reference and prompt library, not a video generator” in launch and agent pages.
- [b02](answers/claude/b02.md) gave the correct five US prices but could not confirm them on the site. [The official USD table](https://motionvideo.xyz/pricing.md) exists. Link it clearly from the HTML pricing page and keep the local-currency offer authoritative for checkout.
- Three branded discovery diagnostics repeated a Black Friday offer. The expired sale copy was in the raw homepage and pricing HTML even though it was not visible in the checked browser. Make the inactive offer absent from the document, not only hidden by client logic.
- The gallery has the original prompt **when the creator shared it**. Free catalog access does not imply free complete Moves/template prompts; both standalone and signed-in tool boundaries should be plain. [Accuracy notes and source links](accuracy.md).

## Why competitors win these questions

The strongest cited references let a reader inspect something immediately: a cut map and timed brief (Refs/Cutsheet), a clip plus the exact shared prompt (24fps/Oneshotted), or runnable code and a license (Codrops, GitHub). MotionVideo has a relevant launch guide and an anonymous MCP, but its clip-specific prompt content disappears in non-JavaScript reads and the first-party MCP example is stale. The web-search spot check put direct competitor or workflow pages above any MotionVideo result on all 10 prompt searches. That was **not** direct Google. [Citation domains, 24 prompt-by-prompt comparisons, and outreach targets](competitors.md).

## Site problems

1. **4/4 targeted video SSR pages:** title/metadata identify the video, but the HTML body contains the gallery instead of its clip-specific title and prompt. The tested browser showed both after hydration.
2. **Inactive sale copy still in raw HTML:** engine answers can quote an offer that is no longer shown to visitors.
3. **No dedicated launch reference page:** `/launch-videos` returns 404; the use-case guide, category and template are separate surfaces.
4. **Pricing page accessibility is not the blocker:** the crawl tool missed INR because of its regex; real HTML and `Product` offers contained local prices. US buyers and AI answers need a discoverable standard USD link.
5. **No broad crawler obstacle observed:** 13/13 synthetic crawler agents received 200; all tested public paths allowed in robots; all 40 sampled URLs passed status/canonical/noindex/text-size checks. That sample does not prove engine indexing, bot IP treatment, or detail-body correctness. [Technical findings](site-findings.md) · [Crawl data](site-check.json).

## Agent check

The free plugin installed on the first attempt in isolation and a fresh Claude Code run retrieved a creator prompt without MotionVideo login. The docs-only plan failed as written because the documented `category` field is rejected; the live server uses `categories`. Two old tool names also failed. The correct unauthed flow is `list-filters` → `search-videos` → `get-video`, with `search-directory` for directories. Update the docs, MCP landing page, and setup `skill.md` together. [Agent evidence and exact calls](agents.md).

## Ranked fixes

Prompt IDs are opportunities, not forecast gains. Prioritize repeated commercial misses and verified failures before broad content work.

| Rank | Action | Evidence and target prompts |
| --: | --- | --- |
| 1 | **Render the public video detail in initial HTML.** Keep a self-canonical URL, visible selected title, credited source, and the creator-shared original prompt; label prompt availability and do not emit paid data. Verify present, unshared, and unknown slug responses without JavaScript. | 4/4 raw detail misses; p01, p03, p04, p06, p12, p13, p18, p21. |
| 2 | **Publish a launch-video examples and prompts hub.** Show three finished examples grouped by goal, with a timed beat, creator credit and source prompt link on each. Connect the free workflow, paid template, and independent renderer choice. | Ref alternatives and brief/value questions: p03, p04, p08, p11, p12, p15, p19, p20, p21; b05. |
| 3 | **Sync live MCP schema and add a runnable no-login example.** Fix `categories`, `list-filters`, and `search-directory` in `/docs/mcp`, `/motionvideo-mcp`, and `/skill.md`. Show a two-tool search/get walkthrough and validate examples against the live schema. | Verified API mismatch; p05, p09, p11, p12, p18, p21; b03. |
| 4 | **Strip expired offer content from server HTML; link USD pricing.** Keep regional price text and offer schema, add the official USD link, and test no offer, active offer and regional exclusion. | US price uncertainty and stale sale in b01/b02/b04; p07, p18, p20. |
| 5 | **Write one MotionVideo vs 24fps page.** Compare public prompt coverage, source licensing, searchable filters, anonymous MCP and the paid motion skill; give each product a best-fit job. | 24fps led p09 and all p18 samples and appeared in p05; use the same buyer question, not a generic competitor page. |
| 6 | **Add explicit brand identity to high-intent pages and profiles.** State `MotionVideo (motionvideo.xyz)`, free gallery, paid skill library and independent rendering; sync GitHub and Peerlist copy. Put real UI input and agent output on the launch page. | b05 selected an unrelated tool; p05, p09, p13, p21. |
| 7 | **Publish one tested prompt-to-render walkthrough.** Show the same 6–10 second clip with source assets you own, exact cue times and both the default and one corrected render. Use it to explain where Remotion and HyperFrames fit without comparing MotionVideo as a renderer. | Roo and renderer docs are concrete; p05, p06, p17, p21–p24. |
| 8 | **Request editorial coverage after fixing the linked pages.** Start with Roo’s prompt roundup and Toolfolio’s library category; supply a permanent public example and the verified free MCP workflow. Disclose affiliation, and keep paid placements separate. | Roo was cited on p06, p13; Toolfolio already lists Prompt Motion and distinguishes generators. |
| 9 | **Add a public “What is this animation called?” example list.** Pair visible UI effects with technique names, timestamps and an example prompt; link to the relevant Moves, not only to checkout. | p02, p10, p14, p16 and p23; users may not know the category words. |

Drafts ready for review: [public video detail SSR](fixes/01-video-detail-ssr.md), [launch-video examples hub](fixes/02-launch-video-examples.md), and [MCP quickstart](fixes/03-mcp-quickstart.md). Nothing was published or changed on the site.

## Measurement and rerun

- The repository uses PostHog for pageviews and selected events. Save a **30-day AI referrals** Trends insight for unique sessions on `$pageview`: include `$referring_domain` for `chatgpt.com`, `chat.openai.com`, `claude.ai`, `perplexity.ai`, `gemini.google.com`, and `copilot.microsoft.com`, or `utm_source` equal to `chatgpt.com` or `openai`. Count each matching session once; break down by landing pathname.
- Build a funnel from the same AI-referral cohort to a **confirmed account creation** event and, separately, confirmed Pro/Business purchase if those events are available. Don’t use a Checkout click as paid revenue. Add a voluntary “ChatGPT / AI assistant” acquisition option if an onboarding question exists. **30-day baseline was not fetched** in this audit; capture sessions, account creations, purchases, and conversion rates before shipping fixes.
- Referral counts understate AI traffic: app clicks and pasted links can lose referrers, and Google AI Mode/Overviews generally look like ordinary Google organic. Verify important URLs in Search Console/Bing and check verified AI crawler visits by page in Cloudflare; neither was measured here.
- After shipping fixes, wait **2–4 weeks**, then repeat the exact same prompts, model, mode and locale into `aeo/answers-YYYY-MM-DD/`. Run `score_answers.py aeo --answers aeo/answers-YYYY-MM-DD`, review and fill `recommended`, rerun the scorer, and compare the new result file to `results.json`. Keep attribution, competitor repeats and consumer-app spot checks separate. Record shipped dates and avoid retuning prompts mid-comparison.

## Limits

One day, one engine and one baseline answer per discovery question, with three runs on only 10 commercial questions. US English is an intended buyer segment, not proof of US geolocation. Repeated samples do not make this a market-wide rankings estimate. No Claude app, ChatGPT, Gemini, Perplexity, Copilot, Google AI Mode or AI Overviews answers were captured. No Bing/Google index access, bot logs or revenue data. A citation is not proof that Claude read or accurately represented the source.

## From the makers of this skill

This is an ad. This audit is a free skill made by Jam (spreadjam.com). It is one snapshot from Claude agent + web search. Jam asks AI engines the same kind of questions on a schedule and keeps the history. Nothing in this report depends on it. https://www.spreadjam.com/start?utm_source=openaeo&utm_content=report
