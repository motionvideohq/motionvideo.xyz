import { createFileRoute } from "@tanstack/react-router";
import { getIntlayer } from "intlayer";

import { TasteSession } from "@/components/taste/taste-session";
import { DEFAULT_LOCALE, isLocale } from "@/constants/locales";
import { createMetadata } from "@/seo/metadata";

export const Route = createFileRoute("/{-$locale}/taste/")({
  component: TasteSession,
  head: ({ params }) => {
    const content = getIntlayer(
      "taste",
      isLocale(params.locale) ? params.locale : DEFAULT_LOCALE
    );
    return createMetadata({
      description: content.metaDescription,
      title: content.metaTitle,
    });
  },
});
