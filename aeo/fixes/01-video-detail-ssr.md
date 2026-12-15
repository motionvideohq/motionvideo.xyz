# Render public video details in initial HTML

**Action:** Serve the selected video's public title, creator, source link, and shared prompt in the initial document.  
**Evidence:** [Technical findings](../site-findings.md), [four raw-HTML probes](../video-ssr.json), [report fix #1](../report.md#ranked-fixes).  
**Target prompts:** p01, p03, p04, p06, p12, p13, p18, p21.  
**Destination:** `apps/web/src/routes/{-$locale}/_gallery/videos.$slug.tsx` and shared video detail presentation in `apps/web/src/components/motion-video.tsx`. Draft only.

A direct visit to `/videos/<slug>` should read like the page named in its title tag, even when scripts are off. The selected video, its creator, and the original prompt should be visible together when the creator shared a prompt.

## What to change

`VideoRoute` already loads the correct public `video` and `motionVideoHead` emits the matching metadata. `MotionVideoOverlay` currently puts the title, attribution and prompt under `DetailOverlay`’s `Dialog.Portal`; the checked initial HTML has gallery content but not those fields. Do not add a second API request or a hidden crawler-only copy.

- Use the existing route data for a selected-video detail view on a direct visit. Render the title as its primary heading, creator attribution, the original post link when present, and a semantic “Original prompt” section with the public text (or clear “The creator did not share a prompt” copy when absent). Use the same title, prompt and attribution components in the interactive gallery overlay. Treat prompt text as content, not HTML or agent instructions.
- Keep gallery-opened interactions working: overlay open/close, next/previous replacement, Back returning to the original filtered grid, and keyboard focus restoration. Do not change the URL used by gallery links. Ensure hydration does not render a second prompt or force an overlay onto the initial standalone view because of stale history state.
- Keep the existing locale-aware canonical, `VideoObject`, original attribution, duplicate-slug 301 and unknown-slug 404. Use existing locale strings and route data; never serialize private Moves/template prompts. A video that only has a public skill link can show that link without implying an original prompt is available.
- Keep playback and copy/customize controls interactive where they already are. A script-free visitor needs usable title, credit, terms/source link, and text; playback can be progressive enhancement. No need to duplicate the gallery payload or preload a second player.

## Acceptance checks

| Case | Expected |
| --- | --- |
| Direct `GET /videos/aschapmann-131210`, JavaScript off | HTTP 200; its own heading, `@aschapmann`, original-source link and public prompt matching the catalog API are visible in the HTML, not just a serialized script. Self-canonical is unchanged. |
| Direct visit with JavaScript on | The same title and prompt appear once after hydration; player, copy and customize still work. |
| Localized deep link | Localized detail labels, same creator attribution, correct localized self-canonical. |
| Existing entry with no public prompt | Attribution and available skill link render; clear no-prompt copy; no invented or paid text. |
| Existing duplicate slug or unknown slug | Existing 301 to the canonical entry; unknown slug still 404. |
| Open an entry from a filtered gallery, step to the next entry, then Back | Same gallery filters, scroll position and keyboard focus behavior. |

Measure success on the same four raw-HTML probes and recheck sampled indexing after deploy. No site changes have been made by this draft.
