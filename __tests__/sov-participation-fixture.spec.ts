/**
 * California's turnout source (opuspopuli#1489), held against the Secretary
 * of State's June 2, 2026 participation table. The table exists only as a
 * PDF, so the fixture is the grid the platform's `parsePdfGrid` made of it,
 * cells placed by position (a public record). This checks the config still
 * describes it: the labels match the counties once cleaned, the columns it
 * reads sum to the State Total, the turnout column is a percent for every
 * county, and the table is the election the config dates.
 *
 * To record a new table's grid, with the monorepo's scraping-pipeline built:
 *   node -e "require('<monorepo>/packages/scraping-pipeline/dist').parsePdfGrid(
 *     require('fs').readFileSync('<table>.pdf'), { columns: 9 })
 *     .then(g => require('fs').writeFileSync('<fixture>.json', JSON.stringify(g)))"
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Source {
  url: string;
  bulk: {
    xlsx: {
      labelColumn: number;
      labelCleanup: string;
      excludeLabels: string[];
      columns: number;
    };
  };
  statistics: {
    vintage: string;
    asOf: string;
    metrics: {
      metric: string;
      unit: string;
      valueColumn: number;
      additive?: boolean;
    }[];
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
  s.url.includes('voter-participation'),
) as Source;
const grid = JSON.parse(
  read('fixtures', 'sov', '2026-primary-participation-grid.json'),
) as string[][];
const counties = (
  JSON.parse(
    read('fixtures', 'census-acs', 'detailed-counties.json'),
  ) as string[][]
)
  .slice(1)
  .map((row) => row[0].replace(/ County, California$/, ''));

describe("California's turnout source against the Statement of Vote's table", () => {
  const { xlsx } = source.bulk;
  const cleanup = new RegExp(xlsx.labelCleanup);
  const label = (row: string[]) =>
    (row[xlsx.labelColumn] ?? '').replace(cleanup, '').trim();
  const rows = grid.filter((row) => counties.includes(label(row)));
  const state = grid.find((row) => xlsx.excludeLabels.includes(label(row)));
  const number = (cell: string) => Number(cell.replace(/[,%]/g, ''));

  it('is the election the config dates', () => {
    const title = grid[0].join(' ');
    const day = new Date(`${source.statistics.asOf}T00:00:00Z`);
    const named = day
      .toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
      .toUpperCase();
    expect(title).toContain(named);
    expect(source.statistics.vintage.toUpperCase()).toContain(
      title.includes('PRIMARY') ? 'PRIMARY' : 'GENERAL',
    );
  });

  it('has the figure columns the layout declares, beside each label', () => {
    for (const row of rows) expect(row).toHaveLength(xlsx.columns + 1);
  });

  it('has every county once, once the footnote stars are cleaned off', () => {
    expect(rows.map(label).sort()).toEqual([...counties].sort());
    expect(state).toBeDefined();
  });

  it('reads columns that sum to the State Total, for each additive metric', () => {
    for (const m of source.statistics.metrics.filter(
      (x) => x.additive !== false,
    )) {
      const sum = rows.reduce((a, row) => a + number(row[m.valueColumn]), 0);
      expect([m.metric, sum]).toEqual([
        m.metric,
        number((state as string[])[m.valueColumn]),
      ]);
    }
  });

  it("reads a percent from the turnout column for every county, and it's ballots over registered", () => {
    const turnout = source.statistics.metrics.find((m) => m.unit === 'percent');
    const registered = source.statistics.metrics.find(
      (m) => m.metric === 'registered_voters',
    );
    const ballots = source.statistics.metrics.find(
      (m) => m.metric === 'ballots_cast',
    );
    const off = rows.filter((row) => {
      const cell = row[turnout!.valueColumn];
      const computed =
        (number(row[ballots!.valueColumn]) /
          number(row[registered!.valueColumn])) *
        100;
      return (
        !/^\d+\.\d+%$/.test(cell) || Math.abs(number(cell) - computed) > 0.01
      );
    });
    expect(off.map(label)).toEqual([]);
  });
});
