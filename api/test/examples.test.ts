import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { earthquakeList, nearby, warningList } from '../src/http/schemas.js';

/** The examples that other parts, such as a front end, build on. */
describe('documented examples', () => {
  it.each([
    ['earthquakes', earthquakeList],
    ['warnings', warningList],
    ['nearby', nearby],
  ])('%s.json follows its schema', (name, schema) => {
    const text = readFileSync(new URL(`../../docs/examples/${name}.json`, import.meta.url), 'utf8');
    expect(() => schema.parse(JSON.parse(text))).not.toThrow();
  });
});
