import { useIntlayer, useLocale } from "react-intlayer";

import type { BriefUsage } from "@/lib/brief-usage";
import { cn } from "@/lib/utils";

/** "Briefs this month: N (MCP a · CI b · editor c)", on /kit and /dashboard/skill. */
export const BriefUsageLine = ({
  usage,
  className,
}: {
  usage: BriefUsage;
  className?: string;
}) => {
  const content = useIntlayer("brief-usage");
  const { locale } = useLocale();
  const number = new Intl.NumberFormat(locale);
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <p className="text-sm font-medium tabular-nums">
        {
          content.line({
            total: number.format(usage.total),
            mcp: number.format(usage.mcp),
            token: number.format(usage.token),
            editor: number.format(usage.editor),
          }).value
        }
      </p>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {content.hint}
      </p>
    </div>
  );
};
