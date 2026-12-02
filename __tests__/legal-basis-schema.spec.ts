/**
 * Schema coverage for `legalBasis` on a data source (opuspopuli#1113).
 *
 * The platform cites the law a figure is computed under — for a county
 * initiative's signature requirement, the statute that sets it — from this
 * field, so that no region's law is written into the platform's own code. A
 * citation the reader can't follow is no citation, so both parts are required
 * and the link must be HTTPS.
 */

import { join } from 'node:path';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withLegalBasis(legalBasis: unknown) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the legalBasis spec',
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
          ...(legalBasis === undefined ? {} : { legalBasis }),
        },
      ],
    },
  };
}

const valid = (legalBasis: unknown) =>
  validateRegionFile(withLegalBasis(legalBasis), schemaPath).valid;

describe('DataSourceConfig.legalBasis (#1113)', () => {
  it('is optional', () => {
    expect(valid(undefined)).toBe(true);
  });

  it('accepts a citation with the official text', () => {
    expect(
      valid({
        citation: 'Example Elections Code §100',
        url: 'https://law.example.gov/elec/100',
      }),
    ).toBe(true);
  });

  it.each([
    ['no url', { citation: 'Example Elections Code §100' }],
    ['no citation', { url: 'https://law.example.gov/elec/100' }],
    [
      'an empty citation',
      { citation: '', url: 'https://law.example.gov/elec/100' },
    ],
    [
      'a link that is not https',
      {
        citation: 'Example Elections Code §100',
        url: 'http://law.example.gov/elec/100',
      },
    ],
    [
      'a field the platform would ignore',
      {
        citation: 'Example Elections Code §100',
        url: 'https://law.example.gov/elec/100',
        rate: 0.1,
      },
    ],
  ])('rejects %s', (_label, legalBasis) => {
    expect(valid(legalBasis)).toBe(false);
  });
});
