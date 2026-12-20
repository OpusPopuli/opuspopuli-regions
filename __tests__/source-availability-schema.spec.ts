/**
 * Schema-spec coverage for declared availability (opuspopuli#1600).
 *
 * A source we can't read stays in the config, marked `unavailable` with a
 * reason from a fixed list, so the page can say what is missing, where we
 * tried and what is in the way. `gaps` records what a readable source lacks.
 * The reason list is closed: free text would reach readers unreviewed.
 */

import { join } from 'node:path';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withSource(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for source availability',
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
          url: 'https://netfile.com/public/landing/SON/campaign',
          dataType: 'campaign_finance',
          contentGoal: 'Campaign disclosure filings for the county',
          ...extra,
        },
      ],
    },
  };
}

describe('Source availability (opuspopuli#1600)', () => {
  it.each([
    'browser-check',
    'scanned-behind-form',
    'no-dates',
    'login-required',
    'not-found',
  ])('accepts an unavailable source with reason %s', (reason) => {
    const result = validateRegionFile(
      withSource({ unavailable: { reason, checkedOn: '2026-12-17' } }),
      schemaPath,
    );
    expect(result.valid).toBe(true);
  });

  it('accepts gaps on a readable source', () => {
    const result = validateRegionFile(
      withSource({
        gaps: [
          {
            field: 'upcomingMeetings',
            reason: 'login-required',
            checkedOn: '2026-12-19',
          },
        ],
      }),
      schemaPath,
    );
    expect(result.valid).toBe(true);
  });

  it('rejects a reason outside the fixed list', () => {
    const result = validateRegionFile(
      withSource({
        unavailable: {
          reason: 'blocked by the county',
          checkedOn: '2026-12-17',
        },
      }),
      schemaPath,
    );
    expect(result.valid).toBe(false);
  });

  it('rejects an unavailable source without the day it was checked', () => {
    const result = validateRegionFile(
      withSource({ unavailable: { reason: 'browser-check' } }),
      schemaPath,
    );
    expect(result.valid).toBe(false);
  });

  it('rejects a free-text note, which would reach readers unreviewed', () => {
    const result = validateRegionFile(
      withSource({
        unavailable: {
          reason: 'browser-check',
          checkedOn: '2026-12-17',
          note: 'Cloudflare',
        },
      }),
      schemaPath,
    );
    expect(result.valid).toBe(false);
  });

  describe('publisher', () => {
    it('accepts a name and an https page', () => {
      const result = validateRegionFile(
        withSource({
          publisher: {
            name: 'Sacramento County Voter Registration and Elections (NetFile)',
            url: 'https://public.netfile.com/pub2/?aid=SCO',
          },
        }),
        schemaPath,
      );
      expect(result.valid).toBe(true);
    });

    it('rejects a page that is not https', () => {
      const result = validateRegionFile(
        withSource({
          publisher: { name: 'County', url: 'http://example.com/' },
        }),
        schemaPath,
      );
      expect(result.valid).toBe(false);
    });

    it('rejects a publisher without a name', () => {
      const result = validateRegionFile(
        withSource({ publisher: { url: 'https://example.gov/' } }),
        schemaPath,
      );
      expect(result.valid).toBe(false);
    });
  });
});
