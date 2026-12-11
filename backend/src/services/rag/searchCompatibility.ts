const ignoredTerms = new Set(
  "a about an and are as at be been but by can could did do does for from had has have he her here him his how i if in into is it its me more most my no not of on or our she should so some than that the their them then there these they this those through to too up us was we were what when where which who why will with would you your"
    .split(" "),
);

export function getLocalSearchTerms(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((word) => word.length >= 2 && word.length <= 64 && !ignoredTerms.has(word)))]
    .slice(0, 12);
}

export function isAtlasSearchUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  const code = "code" in error && typeof error.code === "number" ? error.code : undefined;
  return (
    code === 27 ||
    code === 6047401 ||
    code === 31082 ||
    /(?:search|atlas).{0,80}(?:index).{0,50}(?:not found|does not exist|not ready|building|unavailable)|(?:index).{0,50}(?:still building|not available)/i.test(
      message,
    ) ||
    /(?:\$search|\$vectorSearch).{0,120}(?:requires additional configuration|not enabled|not supported)/i.test(
      message,
    )
  );
}
