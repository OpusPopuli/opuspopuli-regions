/**
 * The statistics block on a county_statistics source (opuspopuli#1485), and
 * the bulk.csv fields only county_thresholds requires.
 */
import { join } from 'node:path';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withSource(source: Record<string, unknown>) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test',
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
          url: 'https://stats.example.gov/counties.csv',
          contentGoal: 'County figures',
          sourceType: 'bulk_download',
          ...source,
        },
      ],
    },
  };
}

const valid = (source: Record<string, unknown>) =>
  validateRegionFile(withSource(source), schemaPath).valid;

const CSV = {
  format: 'csv',
  csv: { fipsColumns: ['STATE', 'COUNTY'], aggregateFilter: { SUMLEV: '040' } },
};
const STATISTICS = {
  vintage: '2024 estimates',
  asOf: '2024-07-01',
  metrics: [
    { metric: 'population', unit: 'people', column: 'POP' },
    { metric: 'median_age', unit: 'years', column: 'AGE', additive: false },
  ],
};

describe('county_statistics schema (opuspopuli#1485)', () => {
  it('accepts a csv source with its metrics, and no single field or valueColumn', () => {
    expect(
      valid({
        dataType: 'county_statistics',
        category: 'Example Population Estimates',
        bulk: CSV,
        statistics: STATISTICS,
      }),
    ).toBe(true);
  });

  it('requires the statistics block', () => {
    expect(valid({ dataType: 'county_statistics', bulk: CSV })).toBe(false);
  });

  it('refuses a metric key, unit or date it does not know', () => {
    const bad = (metric: Record<string, unknown>, asOf = '2024-07-01') =>
      valid({
        dataType: 'county_statistics',
        bulk: CSV,
        statistics: { ...STATISTICS, asOf, metrics: [metric] },
      });
    expect(bad({ metric: 'Median Age', unit: 'years', column: 'AGE' })).toBe(
      false,
    );
    expect(bad({ metric: 'median_age', unit: 'decades', column: 'AGE' })).toBe(
      false,
    );
    expect(
      bad({ metric: 'median_age', unit: 'years', column: 'AGE' }, '7/1/2024'),
    ).toBe(false);
  });

  it('still requires field and valueColumn on a county_thresholds csv', () => {
    expect(valid({ dataType: 'county_thresholds', bulk: CSV })).toBe(false);
    expect(
      valid({
        dataType: 'county_thresholds',
        bulk: {
          ...CSV,
          csv: { ...CSV.csv, field: 'population', valueColumn: 'POP' },
        },
      }),
    ).toBe(true);
  });
});
