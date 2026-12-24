import {
  createFileRoute,
  getRouteApi,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";
import { useIntlayer, useLocale } from "react-intlayer";

import { CopyIcon } from "@/components/copy-icon";
import { BriefUsageLine } from "@/components/kit/brief-usage";
import { LocalizedLink as Link } from "@/components/localized-link";
import { AccountPageHeader, PageMain } from "@/components/page";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTES } from "@/constants/routes";
import { SKILL, skillPackPath, skillZipPath } from "@/constants/skill";
import { useTransientStatus } from "@/hooks/use-transient-status";
import { localizedRedirect } from "@/lib/localized-redirect";
import { Button, buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import {
  createPersonalToken,
  getMySkills,
  revokePersonalToken,
} from "@/server/skill-functions";
import type { PersonalToken, SkillPackSummary } from "@/server/skill-functions";

// The Skills section of the dashboard: download every skill pack the plan
// includes, manage personal access tokens (shown once), and copy install
// steps per agent. Downloads and the Claude Code marketplace are served by
// /api/pro/* (src/server/skills-api.ts).

const routeApi = getRouteApi("/{-$locale}/dashboard/skill");

const TOKEN_PLACEHOLDER = "<token>";

/** A preformatted snippet with a copy button. */
const CopyBlock = ({ text }: { text: string }) => {
  const content = useIntlayer("skills-page");
  const [status, flash] = useTransientStatus<"idle" | "copied">("idle");
  const copied = status === "copied";
  const label = copied ? content.copied.value : content.copy.value;
  return (
    <div className="bg-muted/50 flex items-start gap-2 rounded-xl p-2 pl-4">
      <pre className="min-w-0 flex-1 overflow-x-auto py-1.5 font-mono text-xs">
        <code>{text}</code>
      </pre>
      <Button
        aria-label={label}
        size="sm"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            flash("copied");
          } catch {
            // Clipboard access can be denied; the text stays selectable.
          }
        }}
      >
        <CopyIcon copied={copied} />
        {label}
      </Button>
    </div>
  );
};

const PacksCard = ({ packs }: { packs: SkillPackSummary[] }) => {
  const content = useIntlayer("skills-page");
  const { locale } = useLocale();
  const megabytes = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "megabyte",
    maximumFractionDigits: 1,
  });
  return (
    <Card size="lg">
      <CardHeader>
        <CardTitle>{content.packsTitle}</CardTitle>
        <CardDescription>{content.packsIntro}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {packs.map((pack) => (
            <li
              key={pack.id}
              className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium">{pack.name}</span>
                <span className="text-muted-foreground text-xs">
                  {content.skillsCount({ count: pack.skills.length })} ·{" "}
                  {megabytes.format(pack.size / 1_000_000)} · {content.version}{" "}
                  <code>{pack.version}</code>
                </span>
              </div>
              <a
                href={skillPackPath(pack.id)}
                download
                className={buttonVariants({ variant: "outline" })}
              >
                {content.download}
              </a>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};

type TokenError = "limit" | "no_access" | "failed";

const TokensCard = ({
  tokens,
  fresh,
  onCreated,
}: {
  tokens: PersonalToken[];
  /** The token just created, shown once. */
  fresh: string | null;
  onCreated: (token: string) => void;
}) => {
  const content = useIntlayer("skills-page");
  const { locale } = useLocale();
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TokenError | null>(null);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await createPersonalToken({ data: { name } });
      if (result.ok) {
        setName("");
        onCreated(result.token);
        await router.invalidate();
      } else {
        setError(result.error);
      }
    } catch {
      setError("failed");
    }
    setBusy(false);
  };

  return (
    <Card size="lg">
      <CardHeader>
        <CardTitle>{content.tokensTitle}</CardTitle>
        <CardDescription>{content.tokensIntro}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {fresh && (
          <output className="flex flex-col gap-2">
            <p className="text-sm font-medium">{content.newToken}</p>
            <CopyBlock text={fresh} />
          </output>
        )}
        {tokens.length === 0 ? (
          <p className="text-muted-foreground text-sm">{content.noTokens}</p>
        ) : (
          <ul className="flex flex-col divide-y text-sm">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">{token.name}</span>
                  <span className="text-muted-foreground text-xs">
                    <code>
                      {SKILL.TOKEN_PREFIX}…{token.lastFour}
                    </code>{" "}
                    · {content.created} {date.format(token.createdAt)} ·{" "}
                    {token.lastUsedAt
                      ? `${content.lastUsed.value} ${date.format(token.lastUsedAt)}`
                      : content.neverUsed}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`${content.revoke.value} ${token.name}`}
                  onClick={async () => {
                    await revokePersonalToken({ data: { id: token.id } });
                    await router.invalidate();
                  }}
                >
                  {content.revoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={onCreate} className="flex gap-2">
          <Input
            required
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={content.tokenNamePlaceholder.value}
            aria-label={content.tokenName.value}
            className="flex-1"
          />
          <Button type="submit" disabled={busy}>
            {content.create}
          </Button>
        </form>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {content.errors[error]}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

/** `~/.claude/settings.json`: the marketplace, authenticated by a header. */
const claudeSettings = (origin: string, token: string) =>
  JSON.stringify(
    {
      extraKnownMarketplaces: {
        [SKILL.MARKETPLACE]: {
          source: {
            source: "url",
            url: `${origin}${SKILL.MARKETPLACE_PATH}`,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      },
    },
    null,
    2
  );

/** Downloads every pack and unzips its `skills/` folder into `dir`. */
const downloadCommand = (
  origin: string,
  token: string,
  packs: SkillPackSummary[],
  dir: string
) =>
  [
    `export ${SKILL.TOKEN_ENV}="${token}"`,
    `for pack in ${packs.map((pack) => pack.id).join(" ")}; do`,
    `  curl -fsSL -H "Authorization: Bearer $${SKILL.TOKEN_ENV}" -o "/tmp/motionvideo-$pack.zip" "${origin}${SKILL.MANIFEST_PATH}/$pack.zip"`,
    `  unzip -oq "/tmp/motionvideo-$pack.zip" 'skills/*' -d ${dir}`,
    "done",
  ].join("\n");

/** Agents installed from the command line, by the folder holding `skills/`. */
const AGENT_DIRS = { codex: "~/.agents", cursor: "~/.cursor" } as const;

const InstallCard = ({
  packs,
  origin,
  token,
}: {
  packs: SkillPackSummary[];
  origin: string;
  token: string;
}) => {
  const content = useIntlayer("skills-page");
  return (
    <Card size="lg">
      <CardHeader>
        <CardTitle>{content.installTitle}</CardTitle>
        <CardDescription>{content.installIntro}</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="claude-code">
          <TabsList className="flex-wrap">
            <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
            <TabsTrigger value="claude-ai">Claude.ai</TabsTrigger>
            <TabsTrigger value="codex">Codex</TabsTrigger>
            <TabsTrigger value="cursor">Cursor</TabsTrigger>
            <TabsTrigger value="other">{content.otherAgents}</TabsTrigger>
          </TabsList>
          <TabsContent value="claude-code" className="flex flex-col gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              {content.claudeCodeSettings}
            </p>
            <CopyBlock text={claudeSettings(origin, token)} />
            <p className="text-muted-foreground text-sm">
              {content.claudeCodeInstall}
            </p>
            <CopyBlock
              text={packs
                .map(
                  (pack) => `/plugin install ${pack.id}@${SKILL.MARKETPLACE}`
                )
                .join("\n")}
            />
          </TabsContent>
          <TabsContent value="claude-ai" className="flex flex-col gap-3 pt-2">
            <p className="text-muted-foreground text-sm">{content.claudeAi}</p>
            {packs.map((pack) => (
              <div key={pack.id} className="flex flex-col gap-2">
                <span className="text-sm font-medium">{pack.name}</span>
                <ul className="flex flex-wrap gap-2">
                  {pack.skills.map((skill) => (
                    <li key={skill}>
                      <a
                        href={skillZipPath(pack.id, skill)}
                        download
                        className={buttonVariants({
                          size: "sm",
                          variant: "outline",
                        })}
                      >
                        {skill}.zip
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </TabsContent>
          {(["codex", "cursor"] as const).map((agent) => (
            <TabsContent
              key={agent}
              value={agent}
              className="flex flex-col gap-3 pt-2"
            >
              <p className="text-muted-foreground text-sm">
                {content.agentCommand({ dir: `${AGENT_DIRS[agent]}/skills` })}
              </p>
              <CopyBlock
                text={downloadCommand(origin, token, packs, AGENT_DIRS[agent])}
              />
            </TabsContent>
          ))}
          <TabsContent value="other" className="flex flex-col gap-3 pt-2">
            <p className="text-muted-foreground text-sm">
              {content.otherIntro}
            </p>
            <CopyBlock
              text={downloadCommand(origin, token, packs, "~/.agents")}
            />
          </TabsContent>
        </Tabs>
      </CardContent>
      <CardFooter className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground text-xs text-pretty">
          {content.publicNote}
        </p>
        <Link
          to={ROUTES.DOCS_PAGE}
          params={{ _splat: "skill" }}
          hash="install"
          className={buttonVariants({ variant: "outline" })}
        >
          {content.docsLink}
        </Link>
      </CardFooter>
    </Card>
  );
};

const Skills = () => {
  const content = useIntlayer("skills-page");
  const { packs, tokens, usage, origin } = routeApi.useLoaderData();
  const [fresh, setFresh] = useState<string | null>(null);

  return (
    <PageMain layout="app" width="narrow">
      <AccountPageHeader title={content.title} intro={content.intro} />
      {packs.length === 0 && (
        <Card size="lg">
          <CardHeader>
            <CardTitle>{content.noAccessTitle}</CardTitle>
            <CardDescription>{content.noAccessBody}</CardDescription>
          </CardHeader>
          <CardFooter>
            <Link to={ROUTES.PRO} className={buttonVariants({ size: "lg" })}>
              {content.seePlans}
            </Link>
          </CardFooter>
        </Card>
      )}
      {packs.length > 0 && <PacksCard packs={packs} />}
      {/* Without access, existing tokens stay listed so they can be revoked. */}
      {(packs.length > 0 || tokens.length > 0) && (
        <TokensCard tokens={tokens} fresh={fresh} onCreated={setFresh} />
      )}
      {(packs.length > 0 || usage.total > 0) && (
        <BriefUsageLine usage={usage} className="px-1" />
      )}
      {packs.length > 0 && (
        <InstallCard
          packs={packs}
          origin={origin}
          token={fresh ?? TOKEN_PLACEHOLDER}
        />
      )}
    </PageMain>
  );
};

export const Route = createFileRoute("/{-$locale}/dashboard/skill")({
  component: Skills,
  head: () => createMetadata({ title: "Skills" }),
  loader: async ({ location, params }) => {
    const skills = await getMySkills();
    if (!skills) {
      throw localizedRedirect(ROUTES.SIGN_IN, params.locale, {
        search: { redirect: location.href },
      });
    }
    return skills;
  },
});
