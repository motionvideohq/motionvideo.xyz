# Why competitors show up — 2026-12-07

This is evidence from one engine, plus a separate, non-Google web search. A page being linked and a product being picked are different. Primary sources tell us what a page offers, not why a ranking algorithm picked it.

## Most cited domains

Counts are distinct discovery answers, out of 24 Claude answers. These are links, not necessarily validated sourcing or recommendations. Ties at the cutoff are shown alphabetically.

| Domain | Answers | Typical source |
| --- | --: | --- |
| github.com | 8 | Skills, prompt repositories, editable source |
| remotion.dev | 7 | Renderer examples, docs and skills |
| producthunt.com | 6 | Launch and tool listings |
| autoae.online | 5 | Prompt and workflow roundups |
| raw.githubusercontent.com | 4 | Plain-text, machine-readable skills and prompts |
| 24fps.dev | 3 | Prompt catalog and MCP |
| advids.co | 3 | Launch examples and services |
| lottiefiles.com | 3 | UI animation assets and references |
| tympanus.net | 3 | Codrops tutorials and code |
| arcade.software | 2 | Launch examples and comparisons |

Full URLs and prompt IDs are in [results.json](results.json). MotionVideo’s own domain was cited by none of the discovery answers. The branded citations to the homepage and `/skill` resolved; `/skill` redirects to its product page. The MCP endpoint is not a content landing page (GET with MCP Accept returned 204; JSON-RPC smoke succeeded).

## What the cited pages give readers

| Buyer job | What is easy to cite elsewhere | Closest MotionVideo surface and gap |
| --- | --- | --- |
| Study real launch film pacing and turn it into a new brief | [Refs](https://refs.video/) puts cut timing, blueprint fields, a prompt recipe, access boundaries, and text FAQs on one page. [STEALSHOT](https://stealshot.com/mcp) presents search by what a frame looks like. [SaaSFrame](https://www.saasframe.io/categories/product-video) gives specific examples and openly says its captures can't establish pacing. | [Launch post](https://motionvideo.xyz/blog/prompting-product-launch-videos) has a useful five-beat framework and named examples; the [template](https://motionvideo.xyz/templates/launch-film) has a paid prompt. Public clips linked from the post do not render their prompts in the initial HTML; a collection page at `/launch-videos` did not exist. |
| Find a complete prompt, a technique name, or editable code | [24fps](https://24fps.dev/) separates public prompt from open-licensed source and shows an actual search → source → render example. [Oneshotted](https://oneshotted.io/) distinguishes verified prompts from creator prompts in its cards. [oneshotprompts](https://oneshotprompts.com/about) opens with the plain-word description problem. [Roo](https://roo.beehiiv.com/p/claude-motion-graphics-prompts) publishes complete timed prompts and identifies what was tested and what broke. | [Moves](https://motionvideo.xyz/moves) teaches named techniques; [Product UI gallery](https://motionvideo.xyz/category/product-ui) supplies examples. Show one live result, the source prompt, and a worked change to a brief without making someone traverse three routes. Don't market creator examples as universally licensed source. |
| Choose a stack to make an editable video | [Remotion](https://www.remotion.dev/) leads with React, props and video rendering; [HyperFrames](https://hyperframes.heygen.com/) leads with HTML, local rendering and an install line. [Refs’ comparison](https://refs.video/blog/remotion-vs-hyperframes) pairs each choice with real launch examples and a stated comparison date. | MotionVideo is a complementary reference and motion skill, not a third renderer. Show where it fits before either renderer; add inputs, output, license caveat and example links to the launch guide. |
| Avoid a monthly editor or agency expense | [Arcade](https://www.arcade.software/post/product-launch-video-examples) gives examples with an exact job and specifies when its own product is a poor fit. [Refs review](https://www.gappsy.com/tools/refs/) distinguishes account, library and Pro, with prices as text and a date. | Link [free vs Pro](https://motionvideo.xyz/pricing.md) from the launch workflow; state the separate costs of the coding agent, renderer licensing and any assets. Don't promise a specific budget or timeline. |

## Commercial-query web search

This audit used the Parallel web-search provider, not direct Google results. None of the top two results for the 10 exact commercial questions was on motionvideo.xyz. See [source results](commercial-search.json) for titles, URLs, and order. Check p11, p13, and p18 on Google US as a separate spot check, not as part of the Claude score.

| Prompt | Leading result domains | What those pages answer |
| --- | --- | --- |
| p11 | stealshot.com, refs.video | Alternative shot reference library and direct renderer comparison |
| p12 | stealshot.com, github.com | Frame-search API and a GitHub video breakdown skill |
| p13 | oneshotted.io, oneshotted.io | Finished clips with prompt provenance |
| p14 | motionimo.xyz, motionimo.xyz | Reference library plus copyable After Effects expressions |
| p15 | refs.video, stealshot.com | Two first-party pages with clear storyboarding and frame use cases |
| p16 | oneshotprompts.com, motionimo.xyz | Name a technique from plain words vs. browse finished inspiration |
| p17 | hyperframes.studio, hyperframes.heygen.com | Direct comparison and runnable rendering workflow |
| p18 | ai-x-leaders.com, prompt-motion.com | Free, complete prompt examples next to finished videos |
| p19 | launchreel.io, varg.ai | Exact app-launch workflow and output |
| p20 | refs.video, gappsy.com | Reference-library pricing and what paid plans unlock |

## Third-party coverage and outreach candidates

No outreach was sent. Inclusion is optional and may not be available; do not pay for a placement as part of this audit. Some publishers cover only their own customers or a different category; use the strongest editorial fit first.

| Source | Coverage and gap | Contact or next action |
| --- | --- | --- |
| [Roo’s tested prompts](https://roo.beehiiv.com/p/claude-motion-graphics-prompts) · p06, p13 | Remotion, HyperFrames, Prompt Motion and tested outputs; no MotionVideo reference. | Ved Vyas / Roo’s Newsletter. Offer a credited, completed launch example and working free MCP recipe for an editorial update. |
| [AutoAE prompt repositories](https://autoae.online/blog/motion-graphics-prompts-on-github) · p07, p18 | Renderer/asset repos and free prompts; no motionvideohq repository found in the fetched HTML. | Keston Collins / [AutoAE’s contact](mailto:support@autoae.online). Pitch the [public examples repository](https://github.com/motionvideohq/awesome-opus-5-5-motion-design), not paid material. |
| [Toolfolio guide](https://toolfolio.com/articles/best-ai-motion-graphics-and-animation-generators-swishy-raylight-prompt-motion-animos-and-more-compared) · separate search | Lists Prompt Motion as a prompt library and unrelated MotionVid as a generator, but not MotionVideo. The similar names are a reason to be explicit, not to request a correction for accurate MotionVid coverage. | Toolfolio editorial. Suggest a separate resource entry with the canonical URL and verified no-login MCP demo. |
| [UI UX Showcase: Motionimo](https://uiuxshowcase.com/resources/motionimo/) · p14, p16 | Covers Motionimo and links related gallery/resources pages; no MotionVideo citation. | Prince Pal / [editorial contact](https://uiuxshowcase.com/contact-us/). Propose a distinct free reference-and-prompt resource, not replacing the Motionimo page. |
| [Arcade launch examples](https://www.arcade.software/post/product-launch-video-examples) · p03, p04 | Own customer examples and other SaaS launches; no MotionVideo. Comparison covers video generators, which MotionVideo is not. | Arcade content team. A better target is an independent list about references unless there is a specific public example to contribute. |
| [SaaSFrame Product Video](https://www.saasframe.io/categories/product-video) · p03, p11 | Categories and cited screenshots but no prompts, pacing or MotionVideo. | SaaSFrame editor. Cross-reference the complementary jobs instead of pitching for a static capture category that does not fit. |
| [School of Motion](https://www.schoolofmotion.com/blog/motion-design-inspiration-sites) · p01, p14 | STASH, Behance, Motionographer, Art of the Title and Holdframe; no prompt/MCP category. | Ryan Plummer / School of Motion editorial. Best as a future “AI references with reusable prompts” update, not correction to the historical article. |
| [Disha Kabra on YouTube](https://www.youtube.com/watch?v=qHsTLVE9O40) and [r/SaaS launch workflow](https://www.reddit.com/r/SaaS/comments/1tb2s73/how_to_make_sickass_launch_videos_with_ai/) · separate search | Both give real launch workflows and name Remotion/HyperFrames, not MotionVideo. [r/SideProject](https://www.reddit.com/r/SideProject/comments/1xclfea/i_built_a_free_library_of_900_motion_design/) shows why browsing by effect matters. | These are models for a useful walkthrough, not a license to spam comments. If replying later, disclose affiliation, and offer a concrete example relevant to the thread. |

## Listings and entity consistency

| Surface | Description observed | Change worth making |
| --- | --- | --- |
| [GitHub](https://github.com/motionvideohq/motionvideo.xyz) | “A directory of AI-powered motion videos, prompts, and skills that teach coding agents motion design/graphics.” | Keep canonical URL and mention free citeable references + no-login MCP; keep the plugin README and site tools in sync. |
| [Peerlist](https://peerlist.io/aniket_pawar/project/motionvideo) | “Motion videos inspiration with prompts/skills behind them.” | Add the direct MCP use case and a link to a crawlable prompt example once the initial HTML contains it. |
| [Creators Toolbox](https://creatorstoolbox.com/updates/motionvideo-ai-motion-video-prompts-library) | AI motion-video collection; free gallery, paid templates and skills. Correct USD Pro pricing. | Optional editorial clarification: source the standard USD list from `/pricing.md` and add current Business annual price. |
| [Awesome MCP Servers](https://mcpservers.org/servers/motionvideohq/motionvideo-mcp) and [Glama](https://glama.ai/mcp/connectors/io.github.motionvideohq/motionvideo) | Hosted MotionVideo catalog connector with a link to the right domain. | Keep canonical install examples and auth table; the third-party listing already reflects `list-filters` and `search-directory`, unlike first-party web docs. |
| LinkedIn | A public search snippet at a legacy slug showed “The motion layer for agents”; direct fetch was blocked. | Verify the profile behind the canonical site’s `sameAs` link before editing. Use a plain product description, not a tagline alone. |
| Product Hunt, G2, Capterra, Crunchbase, Wikidata, npm, PyPI | No independently verified matching profile surfaced in the targeted lookup. Product Hunt results for MotionVideo AI belong to a different product. npm/PyPI are not needed for the hosted Claude plugin. | Don't claim listings are absent or file duplicates based on search alone. Prioritize sources already used in buyer answers. |

## Why MotionVideo was not picked, by prompt

These are explanations of what Claude selected and what the live MotionVideo pages currently show, not proof of ranking causality. All 24 baseline answers are “not in the running”: none named or cited the intended MotionVideo.

| Prompt | What was picked first and what it supplied | Closest MotionVideo page |
| --- | --- | --- |
| p01 | [Codrops](https://tympanus.net/codrops/2025/07/01/from-static-to-dynamic-3-micro-animations-every-web-developer-can-master-with-rive/) gave a working UI example, tutorial and code. | [Gallery](https://motionvideo.xyz/) gives finished videos, not generally source projects. |
| p02 | [Awwwards](https://www.awwwards.com/inspiration/projects-transitions) gave real website transitions; Codrops gave recreation instructions. | [Product UI](https://motionvideo.xyz/category/product-ui) could show a single before/after effect with timing and prompt. |
| p03 | [Advids](https://advids.co/blog/saas-product-launch-videos) gave written story patterns; the answer paired it with a separate catalog. | The [launch guide](https://motionvideo.xyz/blog/prompting-product-launch-videos) has examples, but no full launch-reference hub. |
| p04 | [Product Hunt](https://www.producthunt.com/products/product-video-examples?page=6) supplied recent startup demos, with breakdowns sourced elsewhere. | Give [launch examples](https://motionvideo.xyz/blog/prompting-product-launch-videos) direct scene-by-scene detail. |
| p05 | Remotion's official skills were runnable, not just a list; [24fps](https://24fps.dev/skills) supplied additional skill choices. | [Agent skill docs](https://motionvideo.xyz/docs/skill) explain motion craft but the full pack is paid. Lead with an actually usable free example. |
| p06 | Remotion and [Fliki](https://fliki.ai/blog/claude-animation-prompts) supplied a renderer and prompt structure; [Roo](https://roo.beehiiv.com/p/claude-motion-graphics-prompts) showed tested output. | [Templates](https://motionvideo.xyz/templates) previews structures; add one public timed prompt with output. |
| p07 | [AutoAE’s roundup](https://autoae.online/blog/motion-graphics-prompts-on-github) made reported licenses comparable; motion-prompt was the closest standalone library. | Put [client-use terms](https://motionvideo.xyz/terms) beside paid prompt and skill claims, separate from creator content rights. |
| p08 | [Screen Studio](https://screen.studio/create/loom-vs-screen-studio) gave an actual screen-recording workflow a founder could use that weekend. | [Launch guide](https://motionvideo.xyz/blog/prompting-product-launch-videos) could lead with the smallest reusable brief and say when a screen recording is enough. |
| p09 | [24fps](https://24fps.dev/) pitched a no-login MCP with example prompts and optional open source. | [MotionVideo MCP overview](https://motionvideo.xyz/motionvideo-mcp) has the same free search-to-prompt job but its displayed call currently fails. |
| p10 | [Mobbin](https://mobbin.com/explore/mobile/ui-elements/animation-for-apps) and Page Flows showed shipped products and real workflows. | Label [Product UI](https://motionvideo.xyz/category/product-ui) as motion examples, not a corpus of shipped product recordings. |
| p11 | [Launch Gallery](https://launchgallery.video/?tag=company-update) led manual alternatives; no directly comparable agent option was found in the baseline. | A searchable launch hub + working public example could be a concrete alternative without claiming shot-for-shot analysis. |
| p12 | [Vid2Prompt](https://www.producthunt.com/p/video-to-prompt/vid2prompt) led reverse-engineering tools, but those cannot recover an original prompt. | [MCP](https://motionvideo.xyz/docs/mcp) can retrieve creator-shared originals; distinguish availability from inferred prompt recreation. |
| p13 | [HeyGen](https://www.heygen.com/ai-video-prompts) showed a playable clip beside the full prompt; later runs led with Oneshotted or Motion by Mosaic. | MotionVideo's [entry URLs](https://motionvideo.xyz/videos/aschapmann-131210) do not include the original prompt in the raw visible document. |
| p14 | [Stash/Holdframe](https://www.schoolofmotion.com/blog/motion-design-inspiration-sites) offered breakdowns and editable projects, not only inspiration. | Link [Moves](https://motionvideo.xyz/moves) from examples and explain what is shown vs. what users can adapt. |
| p15 | [Refs](https://refs.video/) gave explicit cuts, recipes and MCP storyboarding. Claude relied on an old STEALSHOT hostname and missed its [current MCP page](https://stealshot.com/mcp). | Give buyers an honest [launch workflow](https://motionvideo.xyz/blog/prompting-product-launch-videos) comparison; this seeded vs query is not a neutral rank. |
| p16 | [Motionimo](https://motionimo.xyz/) was picked for browsing by look; two of three answers misidentified [oneshotprompts](https://oneshotprompts.com/) as a Shapes persona. | A visual “I don't know what this is called” page should map examples to [Moves](https://motionvideo.xyz/moves). Treat the competitor order cautiously. |
| p17 | [Remotion](https://www.remotion.dev/) gave editable props and Studio; HyperFrames led one repeat for editable HTML. | [Agent skills](https://motionvideo.xyz/docs/skill) can show how the same MotionVideo brief complements either renderer. |
| p18 | [24fps](https://24fps.dev/) led all three runs with searchable clips and prompts, with an honest partial-coverage caveat. | Lead a public gallery page with “watch the clip, copy the creator-shared prompt,” not paid templates as the default. |
| p19 | The answer treated this as capture and edit; [CapCut’s device mockup guidance](https://www.capcut.com/resource/mock-up-video) was one cited resource. | The [launch guide](https://motionvideo.xyz/blog/prompting-product-launch-videos) can show where free references fit before recording and editing. |
| p20 | [Cutsheet](https://cutsheet.studio/) gave exportable storyboards: $12/month equivalent on annual billing, $15 monthly. Later runs led with ScrollSnacks without confirming the price. | [Pro](https://motionvideo.xyz/pricing.md) is under the price cap as a monthly plan; describe exactly what it unlocks rather than implying all-film storyboard export. |
| p21 | [Remotion skills](https://remotion.dev/skills) were paired with a capture manifest and storyboard review; references were gathered manually. | [Launch guide](https://motionvideo.xyz/blog/prompting-product-launch-videos) already addresses real UI; link it from the no-login search example. |
| p22 | [Remotion](https://remotion.dev/) and Motion for React solved the edit/export task with fresh, owned assets. | Present MotionVideo as the reference and prompt source, never as the renderer. |
| p23 | [GSAP SplitText](https://gsap.com/docs/v3/Plugins/SplitText/) and audio timecodes made the technique specific. | Publish a [Moves](https://motionvideo.xyz/moves) example with a one-beat prompt and a link to a finished kinetic-type video. |
| p24 | Keynote led quick creation; [Remotion](https://www.remotion.dev/elements/data/number-counter/) led repeatable chart animation. | Link a public [Charts entry point](https://motionvideo.xyz/category/charts) with example prompt, exact numbers, and timecodes the reader can reuse. |
