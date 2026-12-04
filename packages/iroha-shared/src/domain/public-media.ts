// The public anime and games parts are a privacy-trimmed projection of the
// canonical media records: public identity, format, status, optional unit
// progress and dates. Scores, provider ids, matching metadata and notes never
// ship. Progress is null when the title has no counted unit (most games).
// original_title is the work's own title in its own language; it is absent
// when the source recorded none, never filled in from the resolved title.
export interface PublicMediaEntry {
  id: string;
  title: string;
  original_title?: string | null;
  original_language?: string | null;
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
  /** The work's own title, when it differs from the resolved title. */
  originalTitle: string | null;
  format: string;
  status: string;
  /** "12/24", "12" or null when the title has no unit. Never "0/0". */
  progress: string | null;
  /** Calendar date (YYYY-MM-DD) of the finish, else the start, else null. */
  date: string | null;
  dateLabel: "Finished" | "Started" | null;
}
