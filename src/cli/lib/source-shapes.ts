/**
 * Fields a data source needs because of its dataType (opuspopuli#1485). JSON
 * Schema can say this only with if/then, which turns the generated
 * DataSourceConfig type into an index-signature intersection, so it's checked
 * here, as the layer-clash rules are.
 *
 * - A county_thresholds `bulk.csv` names its one figure: `field` and
 *   `valueColumn` (the consumer reads exactly that column).
 * - A county_statistics source declares its metrics in `statistics`.
 */
interface SourceLike {
  url?: string;
  dataType?: string;
  bulk?: { csv?: { field?: string; valueColumn?: string } };
  statistics?: unknown;
}

/** One message per source missing what its dataType needs. */
export function sourceShapeErrors(configs: unknown[]): string[] {
  const sources = configs.flatMap(
    (c) =>
      (c as { config?: { dataSources?: SourceLike[] } })?.config?.dataSources ??
      [],
  );
  const errors: string[] = [];
  for (const s of sources) {
    const csv = s.bulk?.csv;
    if (
      s.dataType === 'county_thresholds' &&
      csv &&
      (!csv.field || !csv.valueColumn)
    ) {
      errors.push(
        `county_thresholds source ${s.url}: bulk.csv needs field and valueColumn`,
      );
    }
    if (s.dataType === 'county_statistics' && !s.statistics) {
      errors.push(
        `county_statistics source ${s.url}: needs a statistics block declaring its metrics`,
      );
    }
  }
  return errors;
}
