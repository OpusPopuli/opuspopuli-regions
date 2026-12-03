/**
 * Boundary layers whose rows could take the same code (opuspopuli#1526).
 */
import { boundaryCodeClashes } from '../src/cli/lib/boundary-codes';

const region = (tigerLayers: unknown[]) => ({
  config: { boundarySources: { tigerLayers } },
});
const layer = (jurisdictionType: string, fipsPrefix?: string) => ({
  jurisdictionType,
  layerName: jurisdictionType.toLowerCase(),
  ...(fipsPrefix === undefined ? {} : { fipsPrefix }),
});

describe('boundaryCodeClashes', () => {
  it('flags a city and a school district sharing a seven-digit series', () => {
    const clashes = boundaryCodeClashes([
      region([layer('CITY'), layer('SCHOOL_DISTRICT_HIGH')]),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0]).toContain('CITY');
    expect(clashes[0]).toContain('SCHOOL_DISTRICT_HIGH');
  });

  it('allows them once one has a prefix', () => {
    expect(
      boundaryCodeClashes([
        region([layer('CITY'), layer('SCHOOL_DISTRICT_HIGH', 'scsd-')]),
      ]),
    ).toEqual([]);
  });

  it('allows unprefixed series of different widths: counties and cities', () => {
    expect(
      boundaryCodeClashes([region([layer('COUNTY'), layer('CITY')])]),
    ).toEqual([]);
  });

  it('flags the same prefix on two series of one width', () => {
    expect(
      boundaryCodeClashes([
        region([
          layer('SCHOOL_DISTRICT_UNIFIED', 'sd-'),
          layer('SCHOOL_DISTRICT_ELEMENTARY', 'sd-'),
        ]),
      ]),
    ).toHaveLength(1);
  });

  it('flags a prefix that another extends by digits, not by letters', () => {
    expect(
      boundaryCodeClashes([
        region([layer('CITY', 'x'), layer('SCHOOL_DISTRICT_HIGH', 'x0')]),
      ]),
    ).toHaveLength(1);
    expect(
      boundaryCodeClashes([
        region([layer('COUNTY'), layer('CONGRESSIONAL_DISTRICT', 'cd-')]),
      ]),
    ).toEqual([]);
  });

  it('treats a type of unknown width as able to collide', () => {
    expect(
      boundaryCodeClashes([region([layer('CITY'), layer('TRANSIT_DISTRICT')])]),
    ).toHaveLength(1);
  });

  it('checks across a state and its counties', () => {
    expect(
      boundaryCodeClashes([
        region([layer('CITY')]),
        region([layer('SCHOOL_DISTRICT_UNIFIED')]),
      ]),
    ).toHaveLength(1);
  });

  it('ignores two layers of one type', () => {
    expect(
      boundaryCodeClashes([region([layer('CITY'), layer('CITY')])]),
    ).toEqual([]);
  });
});
