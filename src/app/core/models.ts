// Shapes below mirror the backend contract (Swagger) plus fields observed in live responses.

export interface LoginResponse {
  token: string;
}

export interface Zone {
  zoneId: string;
  name: string;
  securityLevel: 'high' | 'medium' | 'low';
}

export interface Site {
  siteId: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  zones: Zone[];
}

/** Common body for every analytics POST. Times are UTC epoch millis. */
export interface RangeRequest {
  siteId: string;
  fromUtc: number;
  toUtc: number;
}

export interface FootfallResponse {
  siteId: string;
  fromUtc: number;
  toUtc: number;
  footfall: number;
}

export interface DwellResponse {
  siteId: string;
  fromUtc: number;
  toUtc: number;
  avgDwellMinutes: number;
  dwellRecords: number;
}

export interface OccupancyBucket {
  utc: number;
  local: string;
  avg: number;
}

export interface OccupancyResponse {
  siteId: string;
  timezone: string;
  buckets: OccupancyBucket[];
}

export interface DemographicsBucket {
  utc: number;
  local: string;
  male: number;
  female: number;
}

export interface DemographicsResponse {
  siteId: string;
  timezone: string;
  buckets: DemographicsBucket[];
}

export interface EntryExitRecord {
  personId: string;
  personName: string;
  gender?: string;
  zoneId: string;
  zoneName: string;
  severity: string;
  entryUtc: number;
  entryLocal: string;
  exitUtc: number | null;
  exitLocal: string | null;
  dwellMinutes: number | null;
}

export interface EntryExitRequest extends RangeRequest {
  pageSize: number;
  pageNumber: number;
}

export interface EntryExitResponse {
  siteId: string;
  totalRecords: number;
  totalPages: number;
  pageNumber: number;
  pageSize: number;
  records: EntryExitRecord[];
}

/** Normalised Socket.IO `alert` event. */
export interface CrowdAlert {
  id: string;
  action: 'entry' | 'exit' | 'unknown';
  severity: 'high' | 'medium' | 'low' | 'unknown';
  siteId: string | null;
  siteName: string | null;
  zoneId: string | null;
  zoneName: string | null;
  personName: string | null;
  ts: number;
  read: boolean;
}

/** Normalised Socket.IO `live_occupancy` event. */
export interface LiveOccupancyEvent {
  siteId: string | null;
  /** Zone or floor key the count applies to; null means the count is for the whole site. */
  scopeId: string | null;
  scopeName: string | null;
  count: number;
  ts: number;
}

export type ConnectionState = 'connecting' | 'connected' | 'disconnected';
