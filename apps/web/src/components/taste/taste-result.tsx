import type { ReactNode } from "react";
import { useIntlayer, useLocale } from "react-intlayer";
import { Check } from "reicon-react/icons/Check";
import { Link } from "reicon-react/icons/Link";
import { Share } from "reicon-react/icons/Share";

import { LocalizedLink } from "@/components/localized-link";
import { Logomark } from "@/components/logo";
import { localizedPath } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { SITE } from "@/constants/site";
import { absoluteUrl } from "@/constants/url";
import { useTransientStatus } from "@/hooks/use-transient-status";
import { isStyleAxis, valueKey } from "@/lib/taste";
import type { PublicTasteProfile, TasteVideo } from "@/lib/taste";
import { Button } from "@/registry/ui/button";

import { fillText } from "./taste-text";

export interface TasteResultData {
  /** Null until the server has saved the session (no share link yet). */
  sessionId: string | null;
  profile: PublicTasteProfile;
  liked: TasteVideo[];
}

const MAX_GRID = 12;

/** The taste pages' frame: full screen, only the logo above. */
export const TastePage = ({ children }: { children: ReactNode }) => (
  <main className="flex min-h-svh flex-col">
    <header className="flex items-center px-4 py-4 sm:px-6">
      <LocalizedLink
        to={ROUTES.HOME}
        aria-label={SITE.NAME}
        className="focus-visible:ring-ring rounded-md outline-none focus-visible:ring-3"
      >
        <Logomark className="h-5 w-auto" />
      </LocalizedLink>
    </header>
    {children}
  </main>
);

const ShareControls = ({ sessionId }: { sessionId: string }) => {
  const content = useIntlayer("taste");
  const { locale } = useLocale();
  const [status, flash] = useTransientStatus<"idle" | "copied">("idle");
  const url = absoluteUrl(
    localizedPath(ROUTES.TASTE_RESULT.replace("$sessionId", sessionId), locale)
  );
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      flash("copied");
    } catch {
      // Clipboard blocked: the link is still selectable below.
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: content.sharedMetaTitle.value, url });
    } catch {
      // Cancelling the share sheet is not an error.
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="lg" onClick={copy}>
          {status === "copied" ? <Check aria-hidden /> : <Link aria-hidden />}
          {status === "copied" ? content.copied : content.copyLink}
        </Button>
        {canShare && (
          <Button variant="outline" size="lg" onClick={share}>
            <Share aria-hidden />
            {content.share}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground truncate text-xs select-all">{url}</p>
      <output className="sr-only">
        {status === "copied" ? content.copied : ""}
      </output>
    </div>
  );
};

/**
 * A Taste Profile: the share card (palette, counts, rules), the signals
 * behind it, and the liked videos. The owner's page adds its actions.
 */
export const TasteResultView = ({
  result,
  title,
  actions,
  notice,
}: {
  result: TasteResultData;
  title: ReactNode;
  actions?: ReactNode;
  /** Save status or other messages under the actions. */
  notice?: ReactNode;
}) => {
  const content = useIntlayer("taste");
  const { profile, liked } = result;
  const palette = liked
    .map((video) => video.colors[0])
    .filter((hex) => hex !== undefined)
    .slice(0, 5);
  const signals = profile.axes.filter((axis) => axis.lean !== null);
  const counts = fillText(content.counts.value, {
    loved: String(profile.counts.love),
    rejected: String(profile.counts.reject),
    swipes: String(profile.swipes),
    wanted: String(profile.counts.want),
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-8 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <article
          className="relative overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-8"
          style={{
            background:
              palette.length > 1
                ? `linear-gradient(135deg, ${palette.map((hex) => `#${hex}`).join(", ")})`
                : "linear-gradient(135deg, #18181b, #3f3f46)",
          }}
          aria-labelledby="taste-result-title"
        >
          <div className="absolute inset-0 bg-black/45" aria-hidden />
          <div className="relative flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h1
                id="taste-result-title"
                className="text-2xl font-semibold tracking-tight sm:text-3xl"
              >
                {title}
              </h1>
              <p className="text-sm text-white/80">{counts}</p>
            </div>
            {palette.length > 0 && (
              <ul className="flex gap-1.5" aria-hidden>
                {palette.map((hex, index) => (
                  <li
                    // Palettes can repeat a colour.
                    // oxlint-disable-next-line react/no-array-index-key
                    key={`${hex}-${index}`}
                    className="size-7 rounded-full ring-2 ring-white/70"
                    style={{ backgroundColor: `#${hex}` }}
                  />
                ))}
              </ul>
            )}
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-medium tracking-wide text-white/70 uppercase">
                {content.rulesTitle}
              </h2>
              {profile.rules.length > 0 ? (
                <ul className="flex flex-col gap-1.5 text-lg font-medium">
                  {profile.rules.map((rule) => (
                    <li key={rule.axis}>
                      {fillText(content.stances[rule.stance].value, {
                        value:
                          content.values[valueKey(rule.axis, rule.value)].value,
                      })}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-white/80">{content.noRules}</p>
              )}
            </section>
            {liked.length > 0 && (
              <ul className="grid grid-cols-4 gap-2" aria-hidden>
                {liked.slice(0, 4).map((video) => (
                  <li key={video.slug}>
                    <img
                      src={video.poster}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full rounded-lg object-cover"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        <div className="flex flex-col gap-6">
          {result.sessionId && <ShareControls sessionId={result.sessionId} />}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          {notice}
          {signals.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">{content.signalsTitle}</h2>
              <dl className="flex flex-col gap-3">
                {signals.map((axis) => {
                  const lean = axis.lean ?? "";
                  return (
                    <div key={axis.axis} className="flex flex-col gap-1">
                      <dt className="text-muted-foreground text-xs">
                        {isStyleAxis(axis.axis)
                          ? content.axes[axis.axis]
                          : content.axes.content}
                      </dt>
                      <dd className="flex flex-col gap-1">
                        <span className="text-sm">
                          {fillText(
                            content.stances[
                              axis.strength >= 0 ? "prefers" : "avoids"
                            ].value,
                            {
                              value:
                                content.values[valueKey(axis.axis, lean)].value,
                            }
                          )}
                        </span>
                        <span
                          className="bg-muted h-1 overflow-hidden rounded-full"
                          aria-hidden
                        >
                          <span
                            className="bg-foreground block h-full rounded-full"
                            style={{
                              width: `${Math.round(axis.confidence * 100)}%`,
                            }}
                          />
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {fillText(content.confidence.value, {
                            percent: String(Math.round(axis.confidence * 100)),
                          })}
                        </span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          )}
        </div>
      </div>

      <section
        className="flex flex-col gap-4"
        aria-labelledby="taste-liked-title"
      >
        <h2 id="taste-liked-title" className="text-lg font-semibold">
          {content.likedTitle}
        </h2>
        {liked.length > 0 ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {liked.slice(0, MAX_GRID).map((video) => (
              <li key={video.slug}>
                <LocalizedLink
                  to={ROUTES.VIDEO}
                  params={{ slug: video.slug }}
                  className="group focus-visible:ring-ring flex flex-col gap-2 rounded-xl outline-none focus-visible:ring-3"
                >
                  <img
                    src={video.poster}
                    alt=""
                    loading="lazy"
                    width={video.width}
                    height={video.height}
                    className="bg-muted aspect-video w-full rounded-xl object-cover transition-opacity group-hover:opacity-90 motion-reduce:transition-none"
                  />
                  <span className="line-clamp-2 text-sm">{video.title}</span>
                </LocalizedLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{content.noLiked}</p>
        )}
      </section>
    </div>
  );
};
