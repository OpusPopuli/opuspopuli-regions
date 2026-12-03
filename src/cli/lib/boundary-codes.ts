/**
 * Boundary layers whose rows could take the same code (opuspopuli#1526).
 *
 * The consumer stores each boundary row's code (its fipsPrefix plus the
 * source's GEOID) in one column that is unique across every jurisdiction
 * type, and matches each load's rows to existing ones by it. The Census
 * numbers its series independently: a place and a school district can share
 * a seven-digit GEOID. Two layers of different types whose codes can be the
 * same string therefore overwrite each other's rows. That is how ten
 * California cities became school districts.
 *
 * Codes can be equal only when their prefixes are equal and their GEOIDs
 * are the same width, or when one prefix extends the other by digits (a
 * GEOID is all digits). JSON Schema can't express a rule across array
 * items, so it's checked here, within a file and across a state and its
 * counties (which the consumer loads together).
 */
interface LayerLike {
  jurisdictionType: string;
  layerName?: string;
  url?: string;
  fipsField?: string;
  fipsPrefix?: string;
}

/**
 * The width of each Census series' GEOID, by the jurisdiction type it
 * loads. A type missing here, or a layer keyed on a field other than GEOID
 * (a PLACEFP is five digits, not seven), is treated as able to collide with
 * anything that shares its prefix: add the type when a config first loads it.
 */
const GEOID_WIDTH: Readonly<Record<string, number>> = {
  STATE: 2,
  COUNTY: 5,
  CITY: 7,
  CONGRESSIONAL_DISTRICT: 4,
  STATE_SENATE_DISTRICT: 5,
  STATE_ASSEMBLY_DISTRICT: 5,
  SCHOOL_DISTRICT_UNIFIED: 7,
  SCHOOL_DISTRICT_HIGH: 7,
  SCHOOL_DISTRICT_ELEMENTARY: 7,
};

/** The code's width, when it's a GEOID of a known series. */
function geoidWidth(layer: LayerLike): number | undefined {
  if ((layer.fipsField ?? 'GEOID') !== 'GEOID') return undefined;
  return GEOID_WIDTH[layer.jurisdictionType];
}

function canCollide(a: LayerLike, b: LayerLike): boolean {
  const pa = a.fipsPrefix ?? '';
  const pb = b.fipsPrefix ?? '';
  if (pa === pb) {
    const wa = geoidWidth(a);
    const wb = geoidWidth(b);
    return wa === undefined || wb === undefined || wa === wb;
  }
  // Different prefixes: equal codes need one prefix to extend the other by
  // the other's leading digits. Widths aren't compared, which can only flag
  // a pair that couldn't collide.
  const [shorter, longer] = pa.length < pb.length ? [pa, pb] : [pb, pa];
  return (
    longer.startsWith(shorter) && /^\d+$/.test(longer.slice(shorter.length))
  );
}

/** One message per pair of boundary layers whose rows could share a code. */
export function boundaryCodeClashes(configs: unknown[]): string[] {
  // Both kinds of layer write the same code column. A geoportal layer
  // without a fipsField writes no code, so it can't collide.
  const layers = configs.flatMap((c) => {
    const sources = (
      c as {
        config?: {
          boundarySources?: {
            tigerLayers?: LayerLike[];
            geoportalLayers?: LayerLike[];
          };
        };
      }
    )?.config?.boundarySources;
    return [
      ...(sources?.tigerLayers ?? []),
      ...(sources?.geoportalLayers ?? []).filter((l) => l.fipsField),
    ];
  });
  const clashes: string[] = [];
  layers.forEach((a, i) => {
    for (const b of layers.slice(i + 1)) {
      if (a.jurisdictionType === b.jurisdictionType) continue;
      if (!canCollide(a, b)) continue;
      clashes.push(
        `${a.jurisdictionType} layer '${a.layerName ?? a.url}' (fipsPrefix '${a.fipsPrefix ?? ''}') and ` +
          `${b.jurisdictionType} layer '${b.layerName ?? b.url}' (fipsPrefix '${b.fipsPrefix ?? ''}') can give two ` +
          'jurisdictions the same code — give one a distinct fipsPrefix',
      );
    }
  });
  return clashes;
}
