import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { walkJsonFiles } from './helpers';
import { validateRegionFile } from '../src/cli/lib/schema-validator';
import { boundaryCodeClashes } from '../src/cli/lib/boundary-codes';
import { displayLayerClashes } from '../src/cli/lib/display-layers';

const schemaPath = join(__dirname, '..', 'schema', 'region-plugin.schema.json');
const regionsDir = join(__dirname, '..', 'regions');

describe('Region config validation', () => {
  const jsonFiles = walkJsonFiles(regionsDir).map((p) =>
    relative(regionsDir, p),
  );

  it('has at least one region config', () => {
    expect(jsonFiles.length).toBeGreaterThan(0);
  });

  it.each(jsonFiles)('%s passes schema validation', (file) => {
    const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
    // Use the cached `validateRegionFile` so the ajv compile happens once
    // across this whole test file rather than once per `it.each` iteration.
    // Pass the absolute schema path so tests don't depend on `process.cwd()`.
    const result = validateRegionFile(config, schemaPath);
    if (!result.valid) {
      console.error(`${file}:\n  ${result.errors.join('\n  ')}`);
    }
    expect(result.valid).toBe(true);
  });

  it.each(jsonFiles)('%s has matching name and config.regionId', (file) => {
    const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
    expect(config.name).toBe(config.config.regionId);
  });

  it.each(jsonFiles)('%s has valid semver version', (file) => {
    const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
    expect(config.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it.each(jsonFiles)('%s has no duplicate data sources', (file) => {
    const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
    const keys = config.config.dataSources.map(
      (ds: { url: string; dataType: string; category?: string }) =>
        `${ds.url}::${ds.dataType}::${ds.category ?? ''}`,
    );
    const unique = new Set(keys);
    expect(keys.length).toBe(unique.size);
  });

  it.each(jsonFiles)(
    '%s names only columns its explicit bulk headers declare',
    (file) => {
      // The consumer warns and drops a mapped column it cannot find, so a
      // typo here loses that field from every row while the load succeeds.
      type Bulk = {
        headers?: string[];
        columnMappings?: Record<string, string>;
        compositeKey?: string[];
        lobColumns?: string[];
        filters?: Record<string, string>;
      };
      const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
      const unknown = (config.config.dataSources as { bulk?: Bulk }[])
        .filter((ds) => ds.bulk?.headers?.length)
        .flatMap(({ bulk }) => {
          const headers = new Set(bulk!.headers);
          return [
            ...Object.keys(bulk!.columnMappings ?? {}),
            ...(bulk!.compositeKey ?? []),
            ...(bulk!.lobColumns ?? []),
            ...Object.keys(bulk!.filters ?? {}),
          ].filter((col) => !headers.has(col));
        });
      expect(unknown).toEqual([]);
    },
  );

  it.each(jsonFiles)('%s maps every lob column to a field', (file) => {
    // A lob column that is not mapped is resolved and then thrown away.
    type Bulk = {
      columnMappings?: Record<string, string>;
      lobColumns?: string[];
    };
    const config = JSON.parse(readFileSync(join(regionsDir, file), 'utf-8'));
    const unmapped = (config.config.dataSources as { bulk?: Bulk }[]).flatMap(
      ({ bulk }) =>
        (bulk?.lobColumns ?? []).filter(
          (col) => !(col in (bulk?.columnMappings ?? {})),
        ),
    );
    expect(unmapped).toEqual([]);
  });

  describe('cross-file hierarchy assertions', () => {
    type RawConfig = {
      name: string;
      config: { regionId: string; parentRegionId?: string; fipsCode?: string };
    };

    const allConfigs: RawConfig[] = jsonFiles.map((f) =>
      JSON.parse(readFileSync(join(regionsDir, f), 'utf-8')),
    );
    const regionIdSet = new Set(allConfigs.map((c) => c.config.regionId));

    const subRegionFiles = jsonFiles.filter((f) => {
      const c: RawConfig = JSON.parse(
        readFileSync(join(regionsDir, f), 'utf-8'),
      );
      return !!c.config.parentRegionId;
    });

    const countyFiles = jsonFiles.filter((f) => {
      const c: RawConfig = JSON.parse(
        readFileSync(join(regionsDir, f), 'utf-8'),
      );
      return c.config.fipsCode?.length === 5 && !!c.config.parentRegionId;
    });

    it('no two display layers of one type claim the same rows across a state and its counties', () => {
      const states = allConfigs.filter((c) => !c.config.parentRegionId);
      // Every descendant, not just direct children: the consumer loads every
      // enabled plugin under a state together.
      const descendantsOf = (id: string): RawConfig[] =>
        allConfigs
          .filter((c) => c.config.parentRegionId === id)
          .flatMap((c) => [c, ...descendantsOf(c.config.regionId)]);
      const clashes = states.flatMap((state) =>
        displayLayerClashes([state, ...descendantsOf(state.config.regionId)]),
      );
      expect(clashes).toEqual([]);
    });

    it('no two boundary layers of different types can give two jurisdictions the same code (opuspopuli#1526)', () => {
      const states = allConfigs.filter((c) => !c.config.parentRegionId);
      const descendantsOf = (id: string): RawConfig[] =>
        allConfigs
          .filter((c) => c.config.parentRegionId === id)
          .flatMap((c) => [c, ...descendantsOf(c.config.regionId)]);
      const clashes = states.flatMap((state) =>
        boundaryCodeClashes([state, ...descendantsOf(state.config.regionId)]),
      );
      expect(clashes).toEqual([]);
    });

    it.each(subRegionFiles)(
      '%s parentRegionId references an existing region',
      (file) => {
        const c: RawConfig = JSON.parse(
          readFileSync(join(regionsDir, file), 'utf-8'),
        );
        expect(regionIdSet).toContain(c.config.parentRegionId);
      },
    );

    it.each(countyFiles)(
      '%s county fipsCode starts with parent state fipsCode',
      (file) => {
        const c: RawConfig = JSON.parse(
          readFileSync(join(regionsDir, file), 'utf-8'),
        );
        const parent = allConfigs.find(
          (p) => p.config.regionId === c.config.parentRegionId,
        );
        expect(parent).toBeDefined();
        expect(parent!.config.fipsCode).toBeDefined();
        expect(c.config.fipsCode).toMatch(
          new RegExp(`^${parent!.config.fipsCode}`),
        );
      },
    );
  });
});
