/**
 * California's State Controller source (opuspopuli#1488), held against the
 * Controller's real answer for FY 2023–24, recorded in `fixtures/sco`
 * (public domain, per the dataset's license). The platform reads it by county
 * name; this checks the config still describes the file, and does the
 * reconciliation the file allows: it has no state total, so the Controller's
 * own arithmetic is checked instead, per capita against total over population.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Source {
  url: string;
  bulk: { csv: { countyColumn: string; rowFilter: Record<string, string> } };
  statistics: {
    vintage: string;
    asOf: string;
    notCovered: { county: string }[];
    metrics: { metric: string; column: string }[];
  };
}

const read = (...path: string[]) =>
  readFileSync(join(__dirname, ...path), 'utf8');
const config = JSON.parse(
  read('..', 'regions', 'california', 'california.json'),
) as {
  config: { dataSources: Source[] };
};
const source = config.config.dataSources.find((s) =>
  s.url.includes('bythenumbers.sco.ca.gov'),
) as Source;
// Every cell is quoted, and no value holds a comma or a quote.
const [header, ...rows] = read(
  'fixtures',
  'sco',
  'county-expenditures-per-capita-2024.csv',
)
  .trim()
  .split('\n')
  .map((line) => line.split(',').map((cell) => cell.replace(/^"|"$/g, '')));
const column = (name: string) => header.indexOf(name);
const counties = (
  JSON.parse(
    read('fixtures', 'census-acs', 'detailed-counties.json'),
  ) as string[][]
)
  .slice(1)
  .map((row) => row[0].replace(/ County, California$/, ''));

describe("California's Controller source against the Controller's answer", () => {
  const { csv } = source.bulk;
  const names = rows.map((row) => row[column(csv.countyColumn)]);
  const uncovered = source.statistics.notCovered.map((n) => n.county);

  it('has every column the config names', () => {
    for (const name of [
      csv.countyColumn,
      ...Object.keys(csv.rowFilter),
      ...source.statistics.metrics.map((m) => m.column),
    ]) {
      expect(header).toContain(name);
    }
  });

  it('answers for the fiscal year the URL, rowFilter, vintage and asOf all name', () => {
    // A year bumped in some of these and not others would file one fiscal
    // year's figures under another's vintage, overwriting it without a word.
    const year = csv.rowFilter.fiscal_year;
    expect(source.url).toContain(`fiscal_year%3D${year}`);
    expect(source.statistics.asOf).toBe(`${year}-06-30`);
    expect(source.statistics.vintage).toBe(
      `FY ${Number(year) - 1}–${year.slice(2)}`,
    );
    expect(rows.every((row) => row[column('fiscal_year')] === year)).toBe(true);
  });

  it('answers once for every county but the one it says it does not cover', () => {
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => counties.includes(n))).toBe(true);
    const missing = counties.filter((c) => !names.includes(c));
    expect(missing).toEqual(uncovered);
    expect(uncovered).toEqual(['San Francisco']);
  });

  it("reconciles: each county's per-resident figure is its total over its population", () => {
    const off = rows.filter((row) => {
      const total = Number(row[column('total_expenditures')]);
      const population = Number(row[column('estimated_population')]);
      const perCapita = Number(row[column('expenditures_per_capita')]);
      return Math.abs(total / population - perCapita) > 1;
    });
    expect(off.map((row) => row[column(csv.countyColumn)])).toEqual([]);
  });
});
