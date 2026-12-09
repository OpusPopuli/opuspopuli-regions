/**
 * Schema coverage for a region's initiative rules (opuspopuli#1559).
 *
 * The platform computes a county's signature requirement, and the state's
 * own, from these fields alone: the share of the vote, how it rounds, and
 * what it is a share of. None of a region's law lives in the platform's code.
 */

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

const LAW = {
  citation: 'Example Elections Code §100',
  url: 'https://law.example.gov/elec/100',
};

function withSource(extra: Record<string, unknown>) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the initiative rules spec',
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
          url: 'https://elections.example.gov/sov.xlsx',
          dataType: 'county_thresholds',
          contentGoal: 'placeholder',
          sourceType: 'bulk_download',
          bulk: {
            format: 'xlsx',
            xlsx: { sumAllValueColumns: true, electionYear: 2022 },
          },
          ...extra,
        },
      ],
    },
  };
}

const valid = (extra: Record<string, unknown>) =>
  validateRegionFile(withSource(extra), schemaPath).valid;

const STATEWIDE = {
  citation: 'Example Constitution, article 2',
  url: 'https://law.example.gov/const/2',
  statuteShare: 0.05,
  amendmentShare: 0.08,
};

describe('legalBasis: the county initiative rule (#1559)', () => {
  it('accepts a share with what it is a share of', () => {
    expect(
      valid({
        legalBasis: {
          ...LAW,
          share: 0.1,
          specialElectionShare: 0.2,
          rounding: 'up',
          denominator: 'governor_votes',
        },
      }),
    ).toBe(true);
  });

  it.each([
    ['a share with no denominator', { ...LAW, share: 0.1 }],
    [
      'a special-election share with no share',
      { ...LAW, specialElectionShare: 0.2, denominator: 'governor_votes' },
    ],
    ['a share of nothing', { ...LAW, share: 0, denominator: 'governor_votes' }],
    [
      'a share over the whole',
      { ...LAW, share: 1.5, denominator: 'governor_votes' },
    ],
    [
      'a share written as a percentage',
      { ...LAW, share: 10, denominator: 'governor_votes' },
    ],
    [
      'an unknown rounding',
      { ...LAW, share: 0.1, denominator: 'governor_votes', rounding: 'down' },
    ],
    [
      'an unknown denominator',
      { ...LAW, share: 0.1, denominator: 'population' },
    ],
  ])('rejects %s', (_label, legalBasis) => {
    expect(valid({ legalBasis })).toBe(false);
  });
});

describe('statewideInitiative: the state initiative rule (#1559)', () => {
  it('accepts a statute and an amendment share with the law', () => {
    expect(valid({ statewideInitiative: STATEWIDE })).toBe(true);
    expect(
      valid({ statewideInitiative: { ...STATEWIDE, rounding: 'nearest' } }),
    ).toBe(true);
  });

  it.each([
    ['no amendment share', { ...STATEWIDE, amendmentShare: undefined }],
    ['no citation', { ...STATEWIDE, citation: undefined }],
    [
      'a link that is not https',
      { ...STATEWIDE, url: 'http://law.example.gov' },
    ],
    ['a field the platform would ignore', { ...STATEWIDE, petitionDays: 180 }],
  ])('rejects %s', (_label, rule) => {
    expect(
      valid({ statewideInitiative: JSON.parse(JSON.stringify(rule)) }),
    ).toBe(false);
  });
});

describe("California's rules (#1559)", () => {
  const california = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'regions', 'california', 'california.json'),
      'utf8',
    ),
  );
  const votes = california.config.dataSources.find(
    (s: {
      dataType: string;
      bulk?: { xlsx?: { sumAllValueColumns?: boolean } };
    }) =>
      s.dataType === 'county_thresholds' && s.bulk?.xlsx?.sumAllValueColumns,
  );

  it('declares §9118 on the source that supplies its denominator', () => {
    expect(votes.legalBasis).toMatchObject({
      share: 0.1,
      specialElectionShare: 0.2,
      rounding: 'up',
      denominator: 'governor_votes',
    });
  });

  it('declares art. II §8(b), rounded as the Secretary of State publishes it', () => {
    expect(votes.statewideInitiative).toMatchObject({
      statuteShare: 0.05,
      amendmentShare: 0.08,
      rounding: 'nearest',
    });
    // The 2022 figures the Secretary of State publishes, from the 2022
    // Statement of Vote's 10,933,018 votes for Governor.
    expect(
      Math.round(10_933_018 * votes.statewideInitiative.statuteShare),
    ).toBe(546_651);
    expect(
      Math.round(10_933_018 * votes.statewideInitiative.amendmentShare),
    ).toBe(874_641);
  });
});
