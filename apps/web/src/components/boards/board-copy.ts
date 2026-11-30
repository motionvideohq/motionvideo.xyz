import type { IntlayerNode } from "react-intlayer";

type CountForms = Record<
  "one" | "few" | "many" | "other",
  (values: { count: string }) => IntlayerNode<string>
>;

/** "3 items" in the locale's plural form (zero and two read as `other`). */
export const itemCountLabel = (
  forms: CountForms,
  count: number,
  locale: string
) => {
  const category = new Intl.PluralRules(locale).select(count);
  const form =
    category === "one" || category === "few" || category === "many"
      ? forms[category]
      : forms.other;
  return form({ count: new Intl.NumberFormat(locale).format(count) }).value;
};
