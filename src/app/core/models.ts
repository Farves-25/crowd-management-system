export interface Site {
  siteId: string;
  name: string;
  timezone: string;
}

// times are UTC epoch ms
export interface RangeRequest {
  siteId: string;
  fromUtc: number;
  toUtc: number;
}

export interface OccupancyBucket {
  utc: number;
  avg: number;
}

export interface DemographicsBucket {
  utc: number;
  male: number;
  female: number;
}

export interface EntryExitRequest extends RangeRequest {
  pageSize: number;
  pageNumber: number;
}

export interface EntryExitRecord {
  personId: string;
  personName: string;
  gender?: string;
  zoneName: string;
  entryUtc: number;
  exitUtc: number | null;
  dwellMinutes: number | null;
}

export interface EntryExitResponse {
  totalRecords: number;
  totalPages: number;
  records: EntryExitRecord[];
}

export interface AlertEvent {
  eventId: string;
  ts: number;
  // entry, exit, zone-entry, zone-exit
  direction: string;
  severity: string;
  siteId: string;
  zoneName: string;
  personName: string;
}

export interface CrowdAlert extends AlertEvent {
  read: boolean;
}

export interface LiveOccupancyEvent {
  siteId: string;
  siteOccupancy: number;
}
