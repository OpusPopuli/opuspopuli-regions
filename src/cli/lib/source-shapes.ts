/**
 * Fields a data source needs because of its dataType (opuspopuli#1485). JSON
 * Schema can say this only with if/then, which turns the generated
 * DataSourceConfig type into an index-signature intersection, so it's checked
 * here, as the layer-clash rules are.
 *
 * - A county_thresholds `bulk.csv` names its one figure: `field` and
 *   `valueColumn` (the consumer reads exactly that column).
 * - A county_statistics source is a `bulk_download` of one file, `bulk.csv`
 *   or `bulk.xlsx`, with a readable name (`category`) and a `statistics`
 *   block. Each metric is named once and says where it's read: `column` (and
 *   `marginColumn`) in a csv, `valueColumn` in an xlsx. If any metric is
 *   additive, the state's own row must be identified (`aggregateFilter` or
 *   `excludeLabels`), since that row is what the counties must sum to. A
 *   metric and vintage come from one source in the region.
 *
 * - An `api` county_statistics source (the Census Data API, opuspopuli#1486)
 *   answers a JSON grid: `bulk.format: json`, read through `bulk.csv`. A key
 *   named by `apiKeyEnvVar` needs `apiKeyHeader`, the parameter it goes in.
 *   Its state row can come from `stateRowUrl`. A metric that sums `columns`
 *   gives one margin column per value column, or none.
 *
 * - A metric that reads a group's `member` or `memberShare` needs a grouped
 *   sheet (`bulk.xlsx.groups`, opuspopuli#1487), and a grouped sheet's
 *   metrics all read one value column.
 *
 * - A pdf table (opuspopuli#1489) is read through `bulk.xlsx`'s layout.
 * - A csv names its places one way: `fipsColumns` or `countyColumn`
 *   (opuspopuli#1488). A source with `notCovered` counties can't have an
 *   additive metric: the state's total includes the county it leaves out.
 *
 * - `publicComment` (opuspopuli#1495) is read from a meetings source's
 *   agendas, so it belongs on a `meetings` source only, and each `dropLines`
 *   entry must compile as a regular expression.
 *
 * Each is a mistake the sync would otherwise find only when it runs.
 */
interface MetricLike {
  metric?: string;
  column?: string;
  columns?: string[];
  valueColumn?: number;
  marginColumn?: string;
  marginColumns?: string[];
  additive?: boolean;
  read?: string;
  ratioOf?: { numerator?: string; denominator?: string };
}

interface SourceLike {
  url?: string;
  dataType?: string;
  sourceType?: string;
  category?: string;
  api?: { apiKeyEnvVar?: string; apiKeyHeader?: string };
  bulk?: {
    format?: string;
    csv?: {
      field?: string;
      valueColumn?: string;
      aggregateFilter?: Record<string, string>;
      stateRowUrl?: string;
      fipsColumns?: string[];
      countyColumn?: string;
    };
    xlsx?: { excludeLabels?: string[]; groups?: unknown };
  };
  statistics?: {
    vintage?: string;
    metrics?: MetricLike[];
    notCovered?: { county?: string }[];
  };
  publicComment?: { dropLines?: string[] };
}

/** One message per source missing what its dataType needs. */
export function sourceShapeErrors(configs: unknown[]): string[] {
  const sources = configs.flatMap(
    (c) =>
      (c as { config?: { dataSources?: SourceLike[] } })?.config?.dataSources ??
      [],
  );
  return [
    ...sources.flatMap((s) => [
      ...thresholdErrors(s),
      ...statisticsErrors(s),
      ...publicCommentErrors(s),
    ]),
    ...repeatedAcrossSources(sources),
  ];
}

/** A meetings source's agenda passage: on meetings only, with patterns that compile. */
function publicCommentErrors(s: SourceLike): string[] {
  if (!s.publicComment) return [];
  if (s.dataType !== 'meetings') {
    return [
      `${s.dataType} source ${s.url}: publicComment is read from meeting agendas, so it belongs on a meetings source`,
    ];
  }
  return (s.publicComment.dropLines ?? []).flatMap((pattern) => {
    try {
      new RegExp(pattern);
      return [];
    } catch {
      return [
        `meetings source ${s.url}: publicComment.dropLines "${pattern}" isn't a regular expression`,
      ];
    }
  });
}

/** A figure (metric and vintage) comes from one source, or the sync refuses it. */
function repeatedAcrossSources(sources: SourceLike[]): string[] {
  const firstSource = new Map<string, string | undefined>();
  const errors: string[] = [];
  for (const s of sources) {
    if (s.dataType !== 'county_statistics') continue;
    const vintage = s.statistics?.vintage;
    for (const metric of new Set(
      (s.statistics?.metrics ?? []).map((m) => m.metric),
    )) {
      const key = `${metric} (${vintage})`;
      if (firstSource.has(key)) {
        errors.push(
          `county_statistics source ${s.url}: ${key} also comes from ${firstSource.get(key)}`,
        );
      } else {
        firstSource.set(key, s.url);
      }
    }
  }
  return errors;
}

function thresholdErrors(s: SourceLike): string[] {
  const csv = s.bulk?.csv;
  if (s.dataType !== 'county_thresholds' || !csv) return [];
  // Thresholds read by FIPS only (#1131): the countyColumn statistics have
  // isn't one of their layouts.
  return !csv.field || !csv.valueColumn || !csv.fipsColumns
    ? [
        `county_thresholds source ${s.url}: bulk.csv needs field, valueColumn and fipsColumns`,
      ]
    : [];
}

function statisticsErrors(s: SourceLike): string[] {
  const at = `county_statistics source ${s.url}`;
  if (s.dataType !== 'county_statistics') {
    return s.statistics
      ? [
          `${s.dataType} source ${s.url}: statistics belongs only on county_statistics`,
        ]
      : [];
  }
  if (!s.statistics) {
    return [`${at}: needs a statistics block declaring its metrics`];
  }
  const errors: string[] = [];
  if (!s.category) {
    errors.push(`${at}: needs a category, the source name a reader sees`);
  }
  const csv = s.bulk?.csv;
  const xlsx = s.bulk?.xlsx;
  const kinds = ['bulk_download', 'api'];
  if (!kinds.includes(s.sourceType ?? '') || Boolean(csv) === Boolean(xlsx)) {
    errors.push(
      `${at}: must be a bulk_download or api with exactly one of bulk.csv or bulk.xlsx`,
    );
    return errors;
  }
  errors.push(...apiErrors(at, s));
  if (csv && (csv.field || csv.valueColumn)) {
    errors.push(
      `${at}: bulk.csv field and valueColumn are county_thresholds'; name each metric's column instead`,
    );
  }
  const metrics = s.statistics.metrics ?? [];
  errors.push(...metricErrors(at, metrics, csv ? 'csv' : 'xlsx'));
  errors.push(...groupErrors(at, metrics, Boolean(xlsx?.groups)));
  errors.push(...placeErrors(at, s, metrics));
  errors.push(...ratioErrors(at, metrics));
  const stateRow = csv
    ? Object.keys(csv.aggregateFilter ?? {}).length > 0 ||
      Boolean(csv.stateRowUrl)
    : (xlsx?.excludeLabels ?? []).length > 0;
  if (!stateRow && metrics.some((m) => m.additive !== false)) {
    errors.push(
      `${at}: an additive metric needs the state's row identified (${csv ? 'bulk.csv.aggregateFilter or stateRowUrl' : 'bulk.xlsx.excludeLabels'}) to reconcile against, or additive: false`,
    );
  }
  return errors;
}

/** An api source answers a JSON grid, and a key needs its parameter. */
function apiErrors(at: string, s: SourceLike): string[] {
  const errors: string[] = [];
  if (s.sourceType === 'api' && (s.bulk?.format !== 'json' || !s.bulk.csv)) {
    errors.push(
      `${at}: an api source answers a JSON grid; set bulk.format json and read it through bulk.csv`,
    );
  }
  if (s.api?.apiKeyEnvVar && !s.api.apiKeyHeader) {
    errors.push(
      `${at}: api.apiKeyEnvVar needs api.apiKeyHeader, the query parameter the key goes in`,
    );
  }
  return errors;
}

/** Each metric once, read from the kind of column its file has. */
function metricErrors(
  at: string,
  metrics: MetricLike[],
  format: 'csv' | 'xlsx',
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const m of metrics) {
    if (m.metric && seen.has(m.metric)) {
      errors.push(`${at}: metric ${m.metric} is named more than once`);
    }
    if (m.metric) seen.add(m.metric);
    const ok =
      format === 'csv'
        ? csvMetricOk(m)
        : m.valueColumn !== undefined &&
          !m.column &&
          !m.columns &&
          !m.marginColumn &&
          !m.marginColumns;
    if (!ok) {
      errors.push(
        format === 'csv'
          ? `${at}: metric ${m.metric} in a csv names its column (and marginColumn), or columns to sum (and one marginColumn each), not valueColumn`
          : `${at}: metric ${m.metric} in an xlsx names its valueColumn, not column or marginColumn`,
      );
    }
  }
  return errors;
}

/** One column (with its margin) or several to sum (with one margin each). */
function csvMetricOk(m: MetricLike): boolean {
  if (m.valueColumn !== undefined) return false;
  if (m.column) return !m.columns && !m.marginColumns;
  if (!m.columns || m.marginColumn) return false;
  return !m.marginColumns || m.marginColumns.length === m.columns.length;
}

/** Member metrics need a grouped sheet; a grouped sheet reads one column. */
function groupErrors(
  at: string,
  metrics: MetricLike[],
  grouped: boolean,
): string[] {
  const errors: string[] = [];
  for (const m of metrics) {
    errors.push(...memberReadErrors(at, m, grouped));
  }
  if (grouped && metrics.some((m) => m.valueColumn === undefined)) {
    errors.push(`${at}: a grouped sheet's metrics each name their valueColumn`);
    return errors;
  }
  const columns = new Set(metrics.map((m) => m.valueColumn));
  if (grouped && columns.size > 1) {
    errors.push(
      `${at}: a grouped sheet's metrics must all read one valueColumn`,
    );
  }
  return errors;
}

/** A member read needs a grouped sheet, and has no state figure to add up to. */
function memberReadErrors(
  at: string,
  m: MetricLike,
  grouped: boolean,
): string[] {
  if ((m.read ?? 'total') === 'total') return [];
  if (!grouped) {
    return [
      `${at}: metric ${m.metric} reads "${m.read}", which only a grouped sheet (bulk.xlsx.groups) has`,
    ];
  }
  return m.additive === false
    ? []
    : [
        `${at}: metric ${m.metric} reads "${m.read}", which has no state figure to reconcile; set additive: false`,
      ];
}

/** One way of naming places, and no reconciling a total with a county left out. */
function placeErrors(
  at: string,
  s: SourceLike,
  metrics: MetricLike[],
): string[] {
  const errors: string[] = [];
  const csv = s.bulk?.csv;
  if (csv && Boolean(csv.fipsColumns) === Boolean(csv.countyColumn)) {
    errors.push(
      `${at}: bulk.csv names its places by exactly one of fipsColumns and countyColumn`,
    );
  }
  if (s.bulk?.format === 'pdf' && (!s.bulk.xlsx || csv)) {
    errors.push(
      `${at}: a pdf table is read through bulk.xlsx's layout, not bulk.csv`,
    );
  }
  if (csv?.countyColumn && csv.stateRowUrl) {
    errors.push(
      `${at}: stateRowUrl's row is found by FIPS, which a file keyed by countyColumn doesn't have`,
    );
  }
  const notCovered = s.statistics?.notCovered ?? [];
  if (notCovered.length > 0 && metrics.some((m) => m.additive !== false)) {
    errors.push(
      `${at}: a source with notCovered counties can't reconcile an additive metric, since the state's total includes them; set additive: false`,
    );
  }
  return errors;
}

/** A ratio names two of the source's own metrics. */
function ratioErrors(at: string, metrics: MetricLike[]): string[] {
  const names = new Set(metrics.map((m) => m.metric));
  return metrics.flatMap((m) => {
    if (!m.ratioOf) return [];
    const { numerator, denominator } = m.ratioOf;
    const missing = [numerator, denominator].filter((n) => !n || !names.has(n));
    return missing.length > 0
      ? [
          `${at}: metric ${m.metric} is a ratio of ${missing.join(' and ')}, which this source doesn't read`,
        ]
      : [];
  });
}
