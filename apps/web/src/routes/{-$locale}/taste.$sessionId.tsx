import { createFileRoute, notFound } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";
import { useIntlayer } from "react-intlayer";

import { LocalizedLink } from "@/components/localized-link";
import { TastePage, TasteResultView } from "@/components/taste/taste-result";
import { DEFAULT_LOCALE, isLocale } from "@/constants/locales";
import { ROUTES } from "@/constants/routes";
import { buttonVariants } from "@/registry/ui/button";
import { createMetadata } from "@/seo/metadata";
import { getTasteResult } from "@/server/taste-functions";

// A shared Taste Profile: anyone with the link sees the profile and the
// liked videos, signed in or not.
const SharedTaste = () => {
  const content = useIntlayer("taste");
  const result = Route.useLoaderData();
  return (
    <TastePage>
      <TasteResultView
        result={result}
        title={content.sharedMetaTitle}
        actions={
          <LocalizedLink
            to={ROUTES.TASTE}
            className={buttonVariants({ size: "lg" })}
          >
            {content.findYours}
          </LocalizedLink>
        }
      />
    </TastePage>
  );
};

export const Route = createFileRoute("/{-$locale}/taste/$sessionId")({
  loader: async ({ params }) => {
    const result = await getTasteResult({
      data: { sessionId: params.sessionId },
    });
    if (!result) {
      throw notFound();
    }
    return result;
  },
  component: SharedTaste,
  // Personal pages: shareable, but kept out of search.
  staticData: { noIndex: true },
  head: ({ params }) => {
    const content = getIntlayer(
      "taste",
      isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
    );
    return createMetadata({
      description: content.metaDescription,
      title: content.sharedMetaTitle,
    });
  },
});
