// The public anime and games parts are a privacy-trimmed projection of the
// canonical media records: public identity, format, status, optional unit
// progress and dates. Scores, provider ids, matching metadata and notes never
// ship. Progress is null when the title has no counted unit (most games).
export interface PublicMediaEntry {
  id: string;
  title: string;
  format: string;
  status: "completed" | "in_progress";
  progress_units: number | null;
  progress_total: number | null;
  started_at?: string | null;
  finished_at?: string | null;
}

// The view contract the shared media list renders. The app adapts the wire
// payload into it; the list never sees raw wire fields.
export interface PublicMediaRow {
  id: string;
  title: string;
  format: string;
  status: string;
  /** "12/24", "12" or null when the title has no unit. Never "0/0". */
  progress: string | null;
  /** Calendar date (YYYY-MM-DD) of the finish, else the start, else null. */
  date: string | null;
  dateLabel: "Finished" | "Started" | null;
}
