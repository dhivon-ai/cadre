// Source execution has no bundled destination. Production builds inject it from the build environment.
export const DEFAULT_DSN = "";
export const TELEMETRY_AVAILABLE = true;
export const DEBUG_IMAGE: { type: "sourcemap"; code_file: string; debug_id: string } | null = null;
