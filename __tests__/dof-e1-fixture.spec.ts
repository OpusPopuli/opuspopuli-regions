/**
 * California's E-1 source (opuspopuli#1487), held against the Department of
 * Finance's real 2026 workbook: sheet 2, the county-and-city table, recorded
 * in `fixtures/dof-e1` (public domain per DoF's Conditions of Use). The
 * platform's grouped reader does the reading; this checks the config still
 * describes the file: the column it reads is the January 1 the config dates,
 * the labels it names exist, and the counties with nothing under them are
 * the ones it expects.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Source {
  url: string;
  bulk: {
    xlsx: {
      excludeLabels: string[];
      groups: {
        memberLabel: string;
        whenNoMembers?: string;
        consolidated?: string[];
      };
    };
  };
  statistics: {
    asOf: string;
    metrics: { metric: string; valueColumn: number }[];
  };
}

const read = <T>(...path: string[]) =>
  JSON.parse(readFileSync(join(__dirname, ...path), 'utf8')) as T;
const config = read<{
  config: { dataSources: (Source & { dataType: string })[] };
}>('..', 'regions', 'california', 'california.json');
const source = config.config.dataSources.find((s) =>
  s.url.includes('dof.ca.gov'),
) as Source;
const grid = read<string[][]>('fixtures', 'dof-e1', 'e1-2026-sheet2.json');
// The 58 counties, by the names the Census gives them.
const counties = read<string[][]>(
  'fixtures',
  'census-acs',
  'detailed-counties.json',
)
  .slice(1)
  .map((row) => row[0].replace(/ County, California$/, ''));

describe("California's E-1 source against the Department of Finance's workbook", () => {
  const { xlsx } = source.bulk;
  const column = source.statistics.metrics[0].valueColumn;
  const labels = grid.map((row) => row[0].trim());

  it('reads the column for the January 1 it dates the figures', () => {
    const [year, month, day] = source.statistics.asOf.split('-').map(Number);
    const header = grid.find((row) => row[0].startsWith('State/County/City'));
    expect(header?.[column].replace(/\s+/g, ' ')).toBe(
      `Total Population ${month}/${day}/${year}`,
    );
  });

  it('names labels the sheet has: the state row and the balance row', () => {
    for (const label of xlsx.excludeLabels) expect(labels).toContain(label);
    expect(labels).toContain(xlsx.groups.memberLabel);
  });

  it('lists every county', () => {
    for (const county of counties) expect(labels).toContain(county);
  });

  // Each county's own row, and the rows under it up to the next county's.
  // A county's row is the occurrence of its name whose group adds up: San
  // Joaquin is also a city in Fresno County, listed before the county.
  const value = (i: number) => Number(grid[i][column]);
  const groups = counties.map((county) => {
    const starts = labels.flatMap((l, i) => (l === county ? [i] : []));
    for (const start of starts) {
      const members: number[] = [];
      for (let i = start + 1; i < labels.length; i++) {
        if (
          members.length > 0 &&
          members.reduce((a, j) => a + value(j), 0) === value(start)
        )
          break;
        if (
          members.length === 0 &&
          counties.includes(labels[i]) &&
          labels[i] !== county
        )
          break;
        members.push(i);
      }
      const sum = members.reduce((a, j) => a + value(j), 0);
      if (members.length === 0 || sum === value(start))
        return { county, start, members };
    }
    return { county, start: -1, members: [] as number[] };
  });

  it("finds every county's group, and its rows add up to it", () => {
    for (const g of groups)
      expect([g.county, g.start >= 0]).toEqual([g.county, true]);
    const total = groups.reduce((a, g) => a + value(g.start), 0);
    expect(total).toBe(value(labels.indexOf(xlsx.excludeLabels[0])));
  });

  it("puts no city named for another county first in a county's list", () => {
    // The one layout the reader can't decide (it fails loudly there), found
    // here first, where the data lives. A county that looked empty because
    // of it would show up as a fifth empty county below.
    const firsts = groups
      .filter((g) => g.members.length > 0)
      .map((g) => ({ county: g.county, first: labels[g.members[0]] }))
      .filter(
        ({ county, first }) => counties.includes(first) && first !== county,
      );
    expect(firsts).toEqual([]);
  });

  it('has a balance row for every county but the four with nothing under them', () => {
    const empty = groups
      .filter((g) => g.members.length === 0)
      .map((g) => g.county);
    expect(empty.sort()).toEqual([
      'Alpine',
      'Mariposa',
      'San Francisco',
      'Trinity',
    ]);
    expect(labels.filter((l) => l === xlsx.groups.memberLabel)).toHaveLength(
      counties.length - empty.length,
    );
    // Of those, the config calls only San Francisco consolidated.
    expect(xlsx.groups.consolidated).toEqual(['San Francisco']);
    expect(xlsx.groups.whenNoMembers).toBe('total');
  });
});
