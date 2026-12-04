/**
 * The dataType rules the schema can't hold without if/then (opuspopuli#1485):
 * each is a config mistake the sync would otherwise find only when it runs.
 */
import { sourceShapeErrors } from '../src/cli/lib/source-shapes';

const errorsFor = (source: Record<string, unknown>) =>
  sourceShapeErrors([{ config: { dataSources: [{ url: 'u', ...source }] } }]);

const CSV = {
  format: 'csv',
  csv: { fipsColumns: ['STATE', 'COUNTY'], aggregateFilter: { SUMLEV: '040' } },
};
const XLSX = { format: 'xlsx', xlsx: { excludeLabels: ['State Total'] } };
const statistics = (metrics: Record<string, unknown>[]) => ({
  vintage: '2024 estimates',
  asOf: '2024-07-01',
  metrics,
});
const POP_CSV = { metric: 'population', unit: 'people', column: 'POP' };
const POP_XLSX = { metric: 'population', unit: 'people', valueColumn: 1 };
const good = {
  dataType: 'county_statistics',
  sourceType: 'bulk_download',
  category: 'Example Population Estimates',
  bulk: CSV,
  statistics: statistics([POP_CSV]),
};

describe('sourceShapeErrors: county_statistics', () => {
  it('accepts a csv source and an xlsx source', () => {
    expect(errorsFor(good)).toEqual([]);
    expect(
      errorsFor({ ...good, bulk: XLSX, statistics: statistics([POP_XLSX]) }),
    ).toEqual([]);
  });

  it('requires the statistics block and a readable name', () => {
    expect(errorsFor({ ...good, statistics: undefined })).toEqual([
      expect.stringContaining('needs a statistics block'),
    ]);
    expect(errorsFor({ ...good, category: undefined })).toEqual([
      expect.stringContaining('needs a category'),
    ]);
  });

  it('refuses a statistics block on another dataType', () => {
    expect(
      errorsFor({ ...good, dataType: 'county_thresholds', bulk: XLSX }),
    ).toEqual([
      expect.stringContaining('statistics belongs only on county_statistics'),
    ]);
  });

  it('needs a bulk_download of exactly one file', () => {
    const one = expect.stringContaining('exactly one of bulk.csv or bulk.xlsx');
    expect(errorsFor({ ...good, sourceType: 'html_scrape' })).toEqual([one]);
    expect(errorsFor({ ...good, bulk: { format: 'csv' } })).toEqual([one]);
    expect(errorsFor({ ...good, bulk: { ...CSV, xlsx: XLSX.xlsx } })).toEqual([
      one,
    ]);
  });

  it('reads a csv metric by column and an xlsx metric by valueColumn', () => {
    expect(errorsFor({ ...good, statistics: statistics([POP_XLSX]) })).toEqual([
      expect.stringContaining('in a csv names its column'),
    ]);
    expect(
      errorsFor({
        ...good,
        bulk: XLSX,
        statistics: statistics([{ ...POP_XLSX, marginColumn: 'MOE' }]),
      }),
    ).toEqual([expect.stringContaining('in an xlsx names its valueColumn')]);
  });

  it("refuses county_thresholds' single-figure fields on a csv", () => {
    expect(
      errorsFor({
        ...good,
        bulk: {
          ...CSV,
          csv: { ...CSV.csv, field: 'population', valueColumn: 'POP' },
        },
      }),
    ).toEqual([
      expect.stringContaining("field and valueColumn are county_thresholds'"),
    ]);
  });

  it('refuses a metric named twice', () => {
    expect(
      errorsFor({ ...good, statistics: statistics([POP_CSV, POP_CSV]) }),
    ).toEqual([expect.stringContaining('population is named more than once')]);
  });

  it("needs the state's row for an additive metric, not for a median", () => {
    const noStateRow = {
      format: 'csv',
      csv: { fipsColumns: ['STATE', 'COUNTY'] },
    };
    expect(errorsFor({ ...good, bulk: noStateRow })).toEqual([
      expect.stringContaining('bulk.csv.aggregateFilter'),
    ]);
    expect(
      errorsFor({
        ...good,
        bulk: noStateRow,
        statistics: statistics([{ ...POP_CSV, additive: false }]),
      }),
    ).toEqual([]);
    expect(
      errorsFor({
        ...good,
        bulk: { format: 'xlsx', xlsx: {} },
        statistics: statistics([POP_XLSX]),
      }),
    ).toEqual([expect.stringContaining('bulk.xlsx.excludeLabels')]);
  });
});

describe('sourceShapeErrors: across sources', () => {
  const both = (second: Record<string, unknown>) =>
    sourceShapeErrors([
      {
        config: {
          dataSources: [
            { url: 'a', ...good },
            { url: 'b', ...good, ...second },
          ],
        },
      },
    ]);

  it('refuses a figure two sources both supply', () => {
    expect(both({})).toEqual([
      expect.stringContaining('population (2024 estimates) also comes from a'),
    ]);
  });

  it('accepts the same metric in another vintage', () => {
    expect(
      both({
        statistics: { ...statistics([POP_CSV]), vintage: '2023 estimates' },
      }),
    ).toEqual([]);
  });
});

describe('sourceShapeErrors: county_thresholds', () => {
  it('needs field and valueColumn on a csv', () => {
    expect(errorsFor({ dataType: 'county_thresholds', bulk: CSV })).toEqual([
      expect.stringContaining('needs field and valueColumn'),
    ]);
  });
});
