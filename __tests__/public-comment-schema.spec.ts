/**
 * Schema coverage for `publicComment` on a data source (opuspopuli#1495):
 * the agenda passage a meetings source's agendas are read for. Both labels
 * and the agendas' language are required: the passage is shown word for
 * word, so a page in another language must mark it with its own.
 */

import { join } from 'node:path';
import { validateRegionFile } from '../src/cli/lib/schema-validator';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');

function withPublicComment(publicComment: unknown) {
  return {
    name: 'test-region',
    displayName: 'Test Region',
    description: 'Test region for the publicComment spec',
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
          url: 'https://meetings.example.gov/events',
          dataType: 'meetings',
          contentGoal: 'placeholder',
          ...(publicComment === undefined ? {} : { publicComment }),
        },
      ],
    },
  };
}

const valid = (publicComment: unknown) =>
  validateRegionFile(withPublicComment(publicComment), schemaPath).valid;

const PASSAGE = {
  from: 'PUBLIC COMMENT:',
  to: 'AGENDAS AND MATERIALS:',
  language: 'en',
};

describe('DataSourceConfig.publicComment (opuspopuli#1495)', () => {
  it('is optional', () => {
    expect(valid(undefined)).toBe(true);
  });

  it('accepts two labels and a language, with lines to drop or without', () => {
    expect(valid(PASSAGE)).toBe(true);
    expect(valid({ ...PASSAGE, dropLines: ['Page \\d+ of \\d+'] })).toBe(true);
    expect(valid({ ...PASSAGE, language: 'es-US' })).toBe(true);
  });

  it.each([
    ['no start label', { to: PASSAGE.to, language: 'en' }],
    ['no end label', { from: PASSAGE.from, language: 'en' }],
    ['no language', { from: PASSAGE.from, to: PASSAGE.to }],
    ['an empty label', { ...PASSAGE, from: '' }],
    ['a language that is not a tag', { ...PASSAGE, language: 'English' }],
    ['an empty line to drop', { ...PASSAGE, dropLines: [''] }],
    ['a field the platform would ignore', { ...PASSAGE, until: 'x' }],
  ])('refuses %s', (_name, publicComment) => {
    expect(valid(publicComment)).toBe(false);
  });
});
