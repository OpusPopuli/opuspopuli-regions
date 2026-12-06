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
  it('needs field, valueColumn and fipsColumns on a csv', () => {
    expect(errorsFor({ dataType: 'county_thresholds', bulk: CSV })).toEqual([
      expect.stringContaining('needs field, valueColumn and fipsColumns'),
    ]);
  });
});

describe('sourceShapeErrors: an api county_statistics source (opuspopuli#1486)', () => {
  const API = {
    ...good,
    sourceType: 'api',
    api: { apiKeyEnvVar: 'EXAMPLE_KEY', apiKeyHeader: 'key' },
    bulk: {
      format: 'json',
      csv: {
        fipsColumns: ['state', 'county'],
        stateRowUrl: 'https://api.example.gov/data?for=state:98',
        nullTokens: ['-666666666'],
      },
    },
    statistics: statistics([
      {
        metric: 'median_rent',
        unit: 'usd',
        column: 'RENT',
        marginColumn: 'RENT_M',
        additive: false,
      },
      {
        metric: 'rent_burden',
        unit: 'percent',
        columns: ['B30', 'B35'],
        marginColumns: ['B30_M', 'B35_M'],
        additive: false,
      },
    ]),
  };

  it('accepts a JSON grid, its key parameter, a summed metric and a state row by URL', () => {
    expect(errorsFor(API)).toEqual([]);
  });

  it('needs a JSON grid read through bulk.csv', () => {
    expect(errorsFor({ ...API, bulk: { ...API.bulk, format: 'csv' } })).toEqual(
      [expect.stringContaining('an api source answers a JSON grid')],
    );
  });

  it('needs the parameter a key goes in', () => {
    expect(errorsFor({ ...API, api: { apiKeyEnvVar: 'EXAMPLE_KEY' } })).toEqual(
      [expect.stringContaining('needs api.apiKeyHeader')],
    );
  });

  it('accepts stateRowUrl as the state row an additive metric reconciles against', () => {
    expect(errorsFor({ ...API, statistics: statistics([POP_CSV]) })).toEqual(
      [],
    );
  });

  it('refuses a sum with a single margin, or a margin per column that does not match', () => {
    const sum = (m: Record<string, unknown>) =>
      errorsFor({
        ...API,
        statistics: statistics([
          { metric: 'rent_burden', unit: 'percent', additive: false, ...m },
        ]),
      });
    const bad = [expect.stringContaining('or columns to sum')];
    expect(sum({ columns: ['B30', 'B35'], marginColumn: 'B30_M' })).toEqual(
      bad,
    );
    expect(sum({ columns: ['B30', 'B35'], marginColumns: ['B30_M'] })).toEqual(
      bad,
    );
    expect(sum({ column: 'B30', columns: ['B30', 'B35'] })).toEqual(bad);
    expect(sum({ columns: ['B30', 'B35'] })).toEqual([]);
  });
});

describe('sourceShapeErrors: a grouped sheet (opuspopuli#1487)', () => {
  const GROUPED = {
    ...good,
    bulk: {
      format: 'xlsx',
      xlsx: {
        excludeLabels: ['Example State'],
        groups: { memberLabel: 'Unincorporated', whenNoMembers: 'total' },
      },
    },
    statistics: statistics([
      { metric: 'population', unit: 'people', valueColumn: 2 },
      {
        metric: 'unincorporated_share',
        unit: 'percent',
        valueColumn: 2,
        read: 'memberShare',
        additive: false,
      },
    ]),
  };

  it('accepts member metrics on a grouped sheet', () => {
    expect(errorsFor(GROUPED)).toEqual([]);
  });

  it('refuses a member metric on a sheet that is not grouped', () => {
    expect(
      errorsFor({
        ...GROUPED,
        bulk: { format: 'xlsx', xlsx: { excludeLabels: ['Example State'] } },
      }),
    ).toEqual([
      expect.stringContaining('only a grouped sheet (bulk.xlsx.groups) has'),
    ]);
  });

  it('refuses a member metric left additive', () => {
    expect(
      errorsFor({
        ...GROUPED,
        statistics: statistics([
          { metric: 'population', unit: 'people', valueColumn: 2 },
          {
            metric: 'unincorporated_share',
            unit: 'percent',
            valueColumn: 2,
            read: 'memberShare',
          },
        ]),
      }),
    ).toEqual([expect.stringContaining('set additive: false')]);
  });

  it("refuses a grouped sheet's metric with no valueColumn, saying so", () => {
    expect(
      errorsFor({
        ...GROUPED,
        statistics: statistics([
          { metric: 'population', unit: 'people', column: 'POP' },
          {
            metric: 'unincorporated_share',
            unit: 'percent',
            valueColumn: 2,
            read: 'memberShare',
            additive: false,
          },
        ]),
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('each name their valueColumn'),
      ]),
    );
  });

  it("refuses a grouped sheet's metrics reading different columns", () => {
    expect(
      errorsFor({
        ...GROUPED,
        statistics: statistics([
          { metric: 'population', unit: 'people', valueColumn: 2 },
          {
            metric: 'unincorporated_share',
            unit: 'percent',
            valueColumn: 1,
            read: 'memberShare',
            additive: false,
          },
        ]),
      }),
    ).toEqual([expect.stringContaining('must all read one valueColumn')]);
  });
});

describe('sourceShapeErrors: places by name, and counties not covered (opuspopuli#1488)', () => {
  const BY_NAME = {
    ...good,
    bulk: { format: 'csv', csv: { countyColumn: 'entity_name' } },
    statistics: {
      ...statistics([
        {
          metric: 'total_spending',
          unit: 'usd',
          column: 'TOTAL',
          additive: false,
        },
      ]),
      notCovered: [{ county: 'Elm', reason: 'files as a city' }],
    },
  };

  it('accepts a csv keyed by county name, with a county it does not cover', () => {
    expect(errorsFor(BY_NAME)).toEqual([]);
  });

  it('refuses a csv naming its places both ways, or neither', () => {
    const one = [
      expect.stringContaining('exactly one of fipsColumns and countyColumn'),
    ];
    expect(
      errorsFor({
        ...BY_NAME,
        bulk: { format: 'csv', csv: { countyColumn: 'n', fipsColumns: ['S'] } },
      }),
    ).toEqual(one);
    expect(errorsFor({ ...BY_NAME, bulk: { format: 'csv', csv: {} } })).toEqual(
      one,
    );
  });

  it('refuses a state row by URL on a file keyed by name', () => {
    expect(
      errorsFor({
        ...BY_NAME,
        bulk: {
          format: 'csv',
          csv: {
            countyColumn: 'n',
            stateRowUrl: 'https://data.example.gov/state.csv',
          },
        },
      }),
    ).toEqual([
      expect.stringContaining(
        "which a file keyed by countyColumn doesn't have",
      ),
    ]);
  });

  it('refuses an additive metric when a county is not covered', () => {
    expect(
      errorsFor({
        ...BY_NAME,
        bulk: {
          format: 'csv',
          csv: { countyColumn: 'n', aggregateFilter: { n: 'Total' } },
        },
        statistics: { ...BY_NAME.statistics, metrics: [POP_CSV] },
      }),
    ).toEqual([
      expect.stringContaining(
        "notCovered counties can't reconcile an additive metric",
      ),
    ]);
  });
});

describe('sourceShapeErrors: a pdf table (opuspopuli#1489)', () => {
  const PDF = {
    ...good,
    bulk: {
      format: 'pdf',
      xlsx: { excludeLabels: ['State Total'], labelCleanup: '\\s*\\*+$' },
    },
    statistics: statistics([POP_XLSX]),
  };

  it('accepts a pdf read through the xlsx layout', () => {
    expect(errorsFor(PDF)).toEqual([]);
  });

  it('refuses a pdf given a csv layout', () => {
    expect(
      errorsFor({
        ...PDF,
        bulk: { format: 'pdf', csv: { fipsColumns: ['STATE'] } },
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("read through bulk.xlsx's layout"),
      ]),
    );
  });
});

describe("sourceShapeErrors: a ratio of the source's own metrics (opuspopuli#1489)", () => {
  const turnout = {
    metric: 'turnout',
    unit: 'percent',
    column: 'TURN',
    additive: false,
    ratioOf: { numerator: 'ballots', denominator: 'registered' },
  };

  it('accepts a ratio of two metrics the source reads', () => {
    expect(
      errorsFor({
        ...good,
        statistics: statistics([
          { metric: 'registered', unit: 'people', column: 'REG' },
          { metric: 'ballots', unit: 'people', column: 'BAL' },
          turnout,
        ]),
      }),
    ).toEqual([]);
  });

  it('refuses a ratio of a metric the source does not read', () => {
    expect(errorsFor({ ...good, statistics: statistics([turnout]) })).toEqual([
      expect.stringContaining(
        "is a ratio of ballots and registered, which this source doesn't read",
      ),
    ]);
  });
});

describe('sourceShapeErrors: public comment from agendas (opuspopuli#1495)', () => {
  const publicComment = {
    from: 'PUBLIC COMMENT:',
    to: 'AGENDAS AND MATERIALS:',
    language: 'en',
    dropLines: ['Page \\d+ of \\d+'],
  };

  it('accepts it on a meetings source', () => {
    expect(errorsFor({ dataType: 'meetings', publicComment })).toEqual([]);
  });

  it('refuses it on any other source', () => {
    expect(errorsFor({ dataType: 'propositions', publicComment })).toEqual([
      'propositions source u: publicComment is read from meeting agendas, so it belongs on a meetings source',
    ]);
  });

  it("refuses a drop pattern that isn't a regular expression", () => {
    expect(
      errorsFor({
        dataType: 'meetings',
        publicComment: { ...publicComment, dropLines: ['Page (\\d+'] },
      }),
    ).toEqual([
      'meetings source u: publicComment.dropLines "Page (\\d+" isn\'t a regular expression',
    ]);
  });
});
