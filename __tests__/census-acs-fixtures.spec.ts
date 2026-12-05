/**
 * California's ACS sources (opuspopuli#1486), held against the Census Data
 * API's real answers for the 2020–2024 release, recorded in
 * `fixtures/census-acs` (public domain; no key in them). The platform reads
 * these answers through the layout in the config, so every column the config
 * names must be there, and every cell it reads must be a figure or one of
 * its no-value codes. A renamed variable, a release that changes a column's
 * meaning, or a new annotation code fails here before a sync does.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Metric {
  metric: string;
  column?: string;
  columns?: string[];
  marginColumn?: string;
  marginColumns?: string[];
}
interface Source {
  url: string;
  dataType: string;
  bulk: {
    csv: { fipsColumns: string[]; nameColumn?: string; nullTokens: string[] };
  };
  statistics: { metrics: Metric[] };
}

const config = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'regions', 'california', 'california.json'),
    'utf8',
  ),
) as { config: { dataSources: Source[] } };
// The Census's sources: California has other county_statistics sources too.
const sources = config.config.dataSources.filter(
  (s) =>
    s.dataType === 'county_statistics' &&
    new URL(s.url).host === 'api.census.gov',
);
const fixture = (source: Source, kind: 'counties' | 'state'): string[][] =>
  JSON.parse(
    readFileSync(
      join(
        __dirname,
        'fixtures',
        'census-acs',
        `${source.url.includes('/profile') ? 'profile' : 'detailed'}-${kind}.json`,
      ),
      'utf8',
    ),
  ) as string[][];

const PLAIN_NUMBER = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const valueColumns = (m: Metric) => m.columns ?? [m.column as string];
const marginColumns = (m: Metric) =>
  m.marginColumns ?? (m.marginColumn ? [m.marginColumn] : []);

describe("California's ACS sources against the Census's answers", () => {
  it('has the two sources', () => {
    expect(sources).toHaveLength(2);
  });

  describe.each(
    sources.map(
      (s) => [s.url.includes('/profile') ? 'profile' : 'detailed', s] as const,
    ),
  )('%s', (_name, source) => {
    const counties = fixture(source, 'counties');
    const state = fixture(source, 'state');
    const nulls = new Set(source.bulk.csv.nullTokens);
    const read = source.statistics.metrics.flatMap((m) => [
      ...valueColumns(m),
      ...marginColumns(m),
    ]);

    it('answers with every column the config names', () => {
      for (const header of [counties[0], state[0]]) {
        for (const column of read) expect(header).toContain(column);
      }
      expect(counties[0]).toEqual(
        expect.arrayContaining([
          ...source.bulk.csv.fipsColumns,
          source.bulk.csv.nameColumn,
        ]),
      );
    });

    it('answers once for each of the 58 counties, and for the state as 06', () => {
      const header = counties[0];
      const fips = counties
        .slice(1)
        .map((row) =>
          source.bulk.csv.fipsColumns
            .map((c) => row[header.indexOf(c)])
            .join(''),
        );
      expect(new Set(fips).size).toBe(58);
      expect(fips.every((f) => /^06\d{3}$/.test(f))).toBe(true);
      expect(state).toHaveLength(2);
      expect(state[1][state[0].indexOf('state')]).toBe('06');
    });

    it('reads every cell as a figure or one of its no-value codes', () => {
      for (const rows of [counties, state]) {
        const header = rows[0];
        for (const row of rows.slice(1)) {
          for (const column of read) {
            const cell = row[header.indexOf(column)];
            expect(PLAIN_NUMBER.test(cell) || nulls.has(cell)).toBe(true);
          }
        }
      }
    });
  });

  it('publishes no estimate only where the Census says so: median gross rent in Alpine and Sierra', () => {
    const absent = sources.flatMap((source) => {
      const rows = fixture(source, 'counties');
      const header = rows[0];
      const nulls = new Set(source.bulk.csv.nullTokens);
      return rows
        .slice(1)
        .flatMap((row) =>
          source.statistics.metrics
            .filter((m) =>
              valueColumns(m).some((c) => nulls.has(row[header.indexOf(c)])),
            )
            .map((m) => `${row[header.indexOf('county')]} ${m.metric}`),
        );
    });
    expect(absent.sort()).toEqual([
      '003 median_gross_rent',
      '091 median_gross_rent',
    ]);
  });
});
