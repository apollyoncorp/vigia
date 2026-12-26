const ENTITIES: Record<string, string> = { amp: '&', quot: '"', nbsp: ' ', apos: "'", '#39': "'" };

/** Text from a source is data: no markup, no control characters, and a length limit. */
export function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return (
    value
      .slice(0, maxLength * 4)
      .replace(/<[^<>]*>/g, ' ')
      .replace(/&(amp|quot|nbsp|apos|#39);/g, (_, name: string) => ENTITIES[name] as string)
      // eslint-disable-next-line no-control-regex
      .replace(/[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLength)
  );
}
