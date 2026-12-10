/**
 * Schema coverage for a source's document markers (opuspopuli#1560).
 *
 * How a region words its title-and-summary preamble and where its
 * legislative digest starts and ends are the region's own. The platform reads
 * them from here, and declines the step for a source that declares none, so
 * no state's wording lives in its parsers.
 */

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withSource(extra: Record<string, unknown>) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the document markers spec',
    version: '1.0.0',
    config: {
      regionId: 'test-region',
      regionName: 'Test Region',
      description: 'Test',
      timezone: 'America/Los_Angeles',
      stateCode: 'CA',
      fipsCode: '06',
      dataSources: [
        {
          url: 'https://elections.example.gov/measures',
          dataType: 'propositions',
          contentGoal: 'placeholder',
          ...extra,
        },
      ],
    },
  };
}

const valid = (extra: Record<string, unknown>) =>
  validateRegionFile(withSource(extra), schemaPath).valid;

describe('titleAndSummary (#1560)', () => {
  it('accepts a preamble, with or without a title pattern', () => {
    expect(
      valid({ titleAndSummary: { preamble: 'The\\s+Secretary\\s+has' } }),
    ).toBe(true);
    expect(
      valid({
        titleAndSummary: {
          preamble: 'The\\s+Secretary',
          titlePattern: 'STATUTE',
        },
      }),
    ).toBe(true);
  });

  it.each([
    ['no preamble', { titlePattern: 'STATUTE' }],
    ['an empty preamble', { preamble: '' }],
    ['a pattern that is not a regular expression', { preamble: '(unclosed' }],
    ['a field the platform would ignore', { preamble: 'The', flags: 'i' }],
  ])('rejects %s', (_label, titleAndSummary) => {
    expect(valid({ titleAndSummary })).toBe(false);
  });
});

describe('legislativeDigest (#1560)', () => {
  it('accepts a start and an end', () => {
    expect(
      valid({ legislativeDigest: { start: 'DIGEST', end: '\\bWHEREAS\\b' } }),
    ).toBe(true);
  });

  it.each([
    ['no end', { start: 'DIGEST' }],
    ['no start', { end: 'WHEREAS' }],
    ['an end that is not a regular expression', { start: 'DIGEST', end: '[' }],
  ])('rejects %s', (_label, legislativeDigest) => {
    expect(valid({ legislativeDigest })).toBe(false);
  });
});

describe("California's markers (#1560)", () => {
  const sources: Record<string, unknown>[] = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'regions', 'california', 'california.json'),
      'utf8',
    ),
  ).config.dataSources;
  const marker = (key: string) =>
    sources.find((s) => s[key] !== undefined)?.[key] as Record<string, string>;

  it("reads the Attorney General's preamble off its title-and-summary", () => {
    const { preamble, titlePattern } = marker('titleAndSummary');
    expect(
      new RegExp(preamble, 'i').test(
        'The Attorney General of California has prepared the following title and summary of the chief purpose and points of the proposed measure:',
      ),
    ).toBe(true);
    expect(
      new RegExp(titlePattern, 'i').test(
        'ELECTIONS. INITIATIVE CONSTITUTIONAL AMENDMENT.',
      ),
    ).toBe(true);
  });

  it("finds the Legislative Counsel's Digest, in every OCR spelling, and its end", () => {
    const { start, end } = marker('legislativeDigest');
    for (const heading of [
      "LEGISLATIVE COUNSEL'S DIGEST",
      'LEGISLATIVE COUNSEVS DIGEST',
    ]) {
      expect(new RegExp(start, 'i').test(heading)).toBe(true);
    }
    for (const close of [
      'Vote: 2/3.',
      'Resolved by the Assembly',
      'The people of the State of California do enact as follows:',
      'WHEREAS, the',
    ]) {
      expect(new RegExp(end, 'i').test(close)).toBe(true);
    }
  });
});
