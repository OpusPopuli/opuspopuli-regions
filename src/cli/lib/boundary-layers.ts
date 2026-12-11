/**
 * A region file's boundary layers, by kind, for the checks that run across
 * them (boundary-codes.ts, display-layers.ts). Unknown input reads as none.
 */
export function boundaryLayersOf<T>(config: unknown): {
  tiger: T[];
  geoportal: T[];
} {
  const sources = (
    config as {
      config?: {
        boundarySources?: { tigerLayers?: T[]; geoportalLayers?: T[] };
      };
    }
  )?.config?.boundarySources;
  return {
    tiger: sources?.tigerLayers ?? [],
    geoportal: sources?.geoportalLayers ?? [],
  };
}
