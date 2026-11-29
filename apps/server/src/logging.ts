/**
 * Structured request logs. One JSON object per line.
 *
 * Privacy rule: no personal data. The log never contains IP addresses, user
 * agents, auth tokens or subjects, MCP session ids, or tool arguments (search
 * text can contain names or addresses a shopper typed). The fields below are
 * the complete set; a test fails if any other field appears. Spec 05's privacy
 * policy lists these fields.
 */
export interface HttpLogEntry {
  ts: string;
  event: "http_request";
  request_id: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  auth_mode: "none" | "oauth";
}

export interface ToolLogEntry {
  ts: string;
  event: "tool_call";
  request_id: string;
  tool: string;
  outcome: "ok" | "INVALID_INPUT" | "NOT_FOUND" | "UNSUPPORTED_COUNTRY" | "RATE_LIMITED" | "UNAUTHORIZED" | "INTERNAL";
  duration_ms: number;
  result_bytes: number;
}

export type LogEntry = HttpLogEntry | ToolLogEntry;
export type Logger = (entry: LogEntry) => void;

/** Every field that may appear in a log entry, for tests and the privacy policy. */
export const LOG_FIELDS = [
  "ts",
  "event",
  "request_id",
  "method",
  "path",
  "status",
  "duration_ms",
  "auth_mode",
  "tool",
  "outcome",
  "result_bytes",
] as const;

export const stdoutLogger: Logger = (entry) => {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
};

export const silentLogger: Logger = () => {};
