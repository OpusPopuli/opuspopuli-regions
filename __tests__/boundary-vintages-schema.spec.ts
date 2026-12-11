/**
 * Schema coverage for boundary vintages (opuspopuli#1494).
 *
 * A redistricting keeps the same districts under a new map. Both maps load
 * side by side, each with the days it is in effect, and the platform switches
 * by date rather than by deploy.
 */

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { validateRegionFile } from '../src/cli/lib/schema-validator';
import { displayLayerClashes } from '../src/cli/lib/display-layers';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

const LAYER = {
  url: 'https://gis.example.gov/arcgis/rest/services/Districts/FeatureServer/0',
  outFields: 'DISTRICT',
  jurisdictionType: 'CONGRESSIONAL_DISTRICT',
  level: 'FEDERAL',
  nameField: 'DISTRICT',
  districtField: 'DISTRICT',
  ocdIdSegment: '/cd:${district}',
};

function withLayer(layer: Record<string, unknown>) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the boundary vintages spec',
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
          url: 'https://example.gov/feed',
          dataType: 'propositions',
          contentGoal: 'placeholder',
        },
      ],
      boundarySources: {
        ocdIdPrefix: 'ocd-division/country:us/state:ca',
        geoportalLayers: [layer],
      },
    },
  };
}

const valid = (layer: Record<string, unknown>) =>
  validateRegionFile(withLayer(layer), schemaPath).valid;

describe('boundary layer vintages (#1494)', () => {
  it('accepts a map with its vintage and the day it takes effect, drawn from itself', () => {
    expect(
      valid({
        ...LAYER,
        vintage: 'ab-604',
        validFrom: '2027-01-03',
        drawn: true,
      }),
    ).toBe(true);
    expect(valid({ ...LAYER, validUntil: '2027-01-03' })).toBe(true);
  });

  it.each([
    ['a vintage with spaces', { vintage: 'AB 604' }],
    ['a date that is not a date', { validFrom: 'January 3, 2027' }],
    ['a validity that is not a day', { validUntil: '2027-01-03T00:00:00Z' }],
    ['drawn as a string', { drawn: 'yes' }],
  ])('rejects %s', (_label, extra) => {
    expect(valid({ ...LAYER, ...extra })).toBe(false);
  });
});

describe("California's congressional maps (#1494)", () => {
  const boundaries = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'regions', 'california', 'california.json'),
      'utf8',
    ),
  ).config.boundarySources;
  const congress = [
    ...boundaries.tigerLayers,
    ...boundaries.geoportalLayers,
  ].filter(
    (l: { jurisdictionType: string }) =>
      l.jurisdictionType === 'CONGRESSIONAL_DISTRICT',
  );

  it('hands over from the 119th map to AB 604 on January 3, 2027, with no gap or overlap', () => {
    const old = congress.find((l: { vintage?: string }) => !l.vintage);
    const ab604 = congress.find(
      (l: { vintage?: string }) => l.vintage === 'ab-604',
    );
    expect(old.validUntil).toBe('2027-01-03');
    expect(ab604.validFrom).toBe(old.validUntil);
    expect(ab604.validUntil).toBeUndefined();
  });

  it('keys AB 604 by the same OCD ids as the map it replaces', () => {
    for (const layer of congress) {
      expect(layer.ocdIdSegment).toBe('/cd:${district}');
    }
  });
});

describe('a drawn layer among the display layers (#1494)', () => {
  const tiger = {
    layer: 'Legislative/MapServer',
    outFields: 'GEOID,NAME',
    jurisdictionType: 'CONGRESSIONAL_DISTRICT',
    level: 'FEDERAL',
    nameField: 'NAME',
    fipsPrefix: 'cd-',
    display: {
      url: 'https://tiger.example.gov/MapServer',
      layerName: 'CD 500K',
    },
  };
  const config = (drawnPrefix?: string) => ({
    config: {
      boundarySources: {
        tigerLayers: [tiger],
        geoportalLayers: [
          {
            ...LAYER,
            drawn: true,
            sourceName: 'New map',
            ...(drawnPrefix === undefined ? {} : { fipsPrefix: drawnPrefix }),
          },
        ],
      },
    },
  });

  it('claims its own rows by a prefix of its own', () => {
    expect(displayLayerClashes([config('ab604-cd-')])).toEqual([]);
  });

  it('clashes with the map it replaces when it has no prefix', () => {
    expect(displayLayerClashes([config()])).toEqual([
      expect.stringContaining("'New map'"),
    ]);
  });
});
