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

  it('has a balance row for every county but the four with nothing under them', () => {
    // A county with nothing under it is followed directly by the next county.
    const empty = counties.filter((county) => {
      const i = labels.indexOf(county);
      return counties.includes(labels[i + 1]) && labels[i + 1] !== county;
    });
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
