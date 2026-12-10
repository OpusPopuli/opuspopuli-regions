/**
 * Schema coverage for a region's names for its government (opuspopuli#1557).
 *
 * What a state calls its legislative chambers and their members, and what
 * its counties call their board and its members, are the region's own. The
 * platform names them from here, in each language, and says something
 * generic for a region that declares none.
 */

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withConfig(extra: Record<string, unknown>) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the government names spec',
    version: '1.0.0',
    config: {
      regionId: 'test-region',
      regionName: 'Test Region',
      description: 'Test',
      timezone: 'America/Chicago',
      stateCode: 'NE',
      fipsCode: '31',
      dataSources: [
        {
          url: 'https://example.gov/agendas',
          dataType: 'meetings',
          contentGoal: 'placeholder',
        },
      ],
      ...extra,
    },
  };
}

const valid = (extra: Record<string, unknown>) =>
  validateRegionFile(withConfig(extra), schemaPath).valid;

const CHAMBER = {
  districtType: 'STATE_SENATE_DISTRICT',
  chamber: { en: 'Legislature' },
  member: { en: 'state senator', es: 'senador estatal' },
};

describe('legislature (#1557)', () => {
  it('accepts a single chamber, as a unicameral state declares it', () => {
    expect(valid({ legislature: { chambers: [CHAMBER] } })).toBe(true);
  });

  it.each([
    ['no chambers', { chambers: [] }],
    ['three chambers', { chambers: [CHAMBER, CHAMBER, CHAMBER] }],
    [
      'a district type no boundary source loads',
      { chambers: [{ ...CHAMBER, districtType: 'CITY_COUNCIL_DISTRICT' }] },
    ],
    [
      'a name with no English',
      { chambers: [{ ...CHAMBER, chamber: { es: 'Legislatura' } }] },
    ],
    [
      'a language that is not a code',
      { chambers: [{ ...CHAMBER, member: { en: 'senator', spanish: 'x' } }] },
    ],
    ['no member', { chambers: [{ ...CHAMBER, member: undefined }] }],
  ])('rejects %s', (_label, legislature) => {
    expect(
      valid({ legislature: JSON.parse(JSON.stringify(legislature)) }),
    ).toBe(false);
  });
});

describe('countyBoard (#1557)', () => {
  it('accepts a board and its members', () => {
    expect(
      valid({
        countyBoard: {
          name: { en: 'County Commission' },
          member: { en: 'commissioner', es: 'comisionado' },
        },
      }),
    ).toBe(true);
  });

  it('rejects a board with no member title', () => {
    expect(valid({ countyBoard: { name: { en: 'County Commission' } } })).toBe(
      false,
    );
  });
});

describe("California's names (#1557)", () => {
  const config = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'regions', 'california', 'california.json'),
      'utf8',
    ),
  ).config;

  it('names both chambers and their members, in English and Spanish', () => {
    expect(config.legislature.chambers).toEqual([
      expect.objectContaining({
        districtType: 'STATE_ASSEMBLY_DISTRICT',
        chamber: { en: 'Assembly', es: 'Asamblea' },
      }),
      expect.objectContaining({
        districtType: 'STATE_SENATE_DISTRICT',
        member: { en: 'state senator', es: 'senador estatal' },
      }),
    ]);
  });

  it('names its counties’ boards of supervisors', () => {
    expect(config.countyBoard.member.en).toBe('supervisor');
  });
});
