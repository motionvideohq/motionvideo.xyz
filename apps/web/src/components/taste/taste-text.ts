/**
 * Fills a translated template's `{key}` placeholders. (The gallery's
 * fillTemplate lives beside the catalog loader, which this page's bundle
 * must not pull in.)
 */
export const fillText = (template: string, values: Record<string, string>) =>
  template.replaceAll(
    /\{(?<key>\w+)\}/gu,
    (match, key: string) => values[key] ?? match
  );
