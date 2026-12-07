/**
 * California's spending by function (opuspopuli#1536), held against the
 * State Controller's real answer for FY 2023–24, recorded in `fixtures/sco`
 * (public domain, per the dataset's license).
 *
 * The URL's query totals every line of each county's Financial Transactions
 * Report into the County Budget Act's functions, plus a column for what is
 * in no function and one for every line. That definition is ours, so it is
 * reconciled here: for every county, the functions and what is outside them
 * account for every dollar once, and every line together is the Controller's
 * own total from its per-capita dataset, to the dollar.
 *
 * To record a new year's answer, after updating the config:
 *   curl -s "<the source's url>" -o fixtures/sco/county-expenditures-by-area-<year>.csv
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
    metrics: { metric: string; column: string; additive?: boolean }[];
  };
}

const read = (...path: string[]) =>
  readFileSync(join(__dirname, ...path), 'utf8');
const sources = (
  JSON.parse(read('..', 'regions', 'california', 'california.json')) as {
    config: { dataSources: Source[] };
  }
).config.dataSources;
const areas = sources.find((s) => s.url.includes('uctr-c2j8')) as Source;
const perCapita = sources.find((s) => s.url.includes('miui-wb29')) as Source;

/** A Controller csv: every cell quoted, none holding a comma or a quote. */
const table = (file: string) => {
  const [header, ...rows] = read('fixtures', 'sco', file)
    .trim()
    .split('\n')
    .map((line) => line.split(',').map((c) => c.replace(/^"|"$/g, '')));
  return { header, rows, at: (name: string) => header.indexOf(name) };
};
const byArea = table('county-expenditures-by-area-2024.csv');
const totals = table('county-expenditures-per-capita-2024.csv');

const county = (row: string[]) => row[byArea.at('entity_name')];
const cell = (row: string[], name: string) => Number(row[byArea.at(name)]);
const functions = areas.statistics.metrics.map((m) => m.column);

describe("California's spending by function, against the Controller's answer", () => {
  it('has every column the config names', () => {
    for (const name of [
      areas.bulk.csv.countyColumn,
      ...Object.keys(areas.bulk.csv.rowFilter),
      ...functions,
      'outside_areas',
      'all_lines',
    ]) {
      expect(byArea.header).toContain(name);
    }
  });

  it('names the County Budget Act functions, none of them additive', () => {
    expect(functions).toEqual([
      'spending_general_government',
      'spending_public_protection',
      'spending_public_ways',
      'spending_health_sanitation',
      'spending_public_assistance',
      'spending_education',
      'spending_recreation_culture',
      'spending_debt_service',
    ]);
    expect(areas.statistics.metrics.every((m) => m.additive === false)).toBe(
      true,
    );
  });

  it('answers for the same fiscal year as the per-capita source, everywhere it names one', () => {
    // Read beside the total from that source, so a year bumped in one and
    // not the other would rank one year's functions under another's total.
    const year = areas.bulk.csv.rowFilter.fiscal_year;
    expect(perCapita.bulk.csv.rowFilter.fiscal_year).toBe(year);
    expect(areas.url).toContain(`fiscal_year%3D${year}`);
    expect(areas.statistics.vintage).toBe(perCapita.statistics.vintage);
    expect(areas.statistics.asOf).toBe(perCapita.statistics.asOf);
    expect(
      byArea.rows.every((row) => row[byArea.at('fiscal_year')] === year),
    ).toBe(true);
  });

  it('answers for the same counties as the per-capita source, and no other', () => {
    const names = byArea.rows.map(county);
    const expected = totals.rows.map((row) => row[totals.at('entity_name')]);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual([...expected].sort());
    expect(areas.statistics.notCovered).toEqual(
      perCapita.statistics.notCovered,
    );
  });

  it('places every dollar once: the functions and what is outside them sum to all of it', () => {
    // A line counted in two columns, or a category the Controller adds that
    // is in neither, shows here (unless two such errors cancel to the dollar,
    // which the match against the Controller's total below makes vanishing).
    const off = byArea.rows.filter((row) => {
      const placed =
        functions.reduce((sum, f) => sum + cell(row, f), 0) +
        cell(row, 'outside_areas');
      return Math.abs(placed - cell(row, 'all_lines')) > 1;
    });
    expect(off.map(county)).toEqual([]);
  });

  it("reconciles: every line together is the Controller's own total, to the dollar", () => {
    const total = new Map(
      totals.rows.map((row) => [
        row[totals.at('entity_name')],
        Number(row[totals.at('total_expenditures')]),
      ]),
    );
    const off = byArea.rows.filter(
      (row) =>
        Math.abs(cell(row, 'all_lines') - (total.get(county(row)) ?? NaN)) > 1,
    );
    expect(off.map(county)).toEqual([]);
  });

  it('has no negative function, which the sync would refuse', () => {
    const negative = byArea.rows.filter((row) =>
      functions.some((f) => cell(row, f) < 0),
    );
    expect(negative.map(county)).toEqual([]);
  });

  it('counts county hospitals toward health (#1536)', () => {
    // Santa Clara runs its hospitals in an enterprise fund; with them, health
    // is its largest function, as it is for a county that runs one in the
    // general fund.
    const santaClara = byArea.rows.find((row) => county(row) === 'Santa Clara');
    const largest = functions.reduce((a, b) =>
      cell(santaClara as string[], a) >= cell(santaClara as string[], b)
        ? a
        : b,
    );
    expect(largest).toBe('spending_health_sanitation');
  });
});
