/**
 * Minimal structured logger.
 *
 * Privacy rule (FR-13): resume text, job-description text, contact details and
 * file contents are never logged. Only identifiers, statuses, sizes and
 * durations are recorded.
 */

type Level = "info" | "warn" | "error";

function emit(level: Level, event: string, fields?: Record<string, unknown>): void {
  const entry = { level, event, time: new Date().toISOString(), ...fields };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: Record<string, unknown>) => emit("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => emit("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => emit("error", event, fields),
};
