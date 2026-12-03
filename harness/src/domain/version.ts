export const CADRE_RUNTIME_VERSION = "4.3.0";
export const COMPATIBLE_RUNTIME_VERSIONS = ["3.9.0", "3.9.1", "3.9.2", "4.0.0", "4.1.0", "4.2.0"] as const;

/** These releases share the receipt-based project contract; labels need no rewrite. */
export function isCompatibleRuntimeVersion(version: unknown): boolean {
  return typeof version === "string" && (version === CADRE_RUNTIME_VERSION
    || (COMPATIBLE_RUNTIME_VERSIONS as readonly string[]).includes(version));
}
export const TEMPLATE_SET_VERSION = "v10";
export const COMPATIBLE_TEMPLATE_SET_VERSIONS = ["v5", "v6", "v7", "v8", "v9", TEMPLATE_SET_VERSION] as const;
export function isCompatibleTemplateSet(version: unknown): boolean {
  return typeof version === "string" && (COMPATIBLE_TEMPLATE_SET_VERSIONS as readonly string[]).includes(version);
}
/** Ordered template-set comparison, so contract checks keep working across template bumps. */
export function templateSetAtLeast(version: unknown, minimum: number): boolean {
  const match = typeof version === "string" ? /^v([1-9][0-9]*)$/.exec(version) : null;
  return match !== null && Number(match[1]) >= minimum;
}

/** True when a label is a well-formed release this runtime cannot know about yet. */
export function isNewerThanRuntime(project: { runtimeVersion?: unknown; templateSetVersion?: unknown } | null | undefined): boolean {
  const current = /^v([1-9][0-9]*)$/.exec(TEMPLATE_SET_VERSION)!;
  const template = typeof project?.templateSetVersion === "string" ? /^v([1-9][0-9]*)$/.exec(project.templateSetVersion) : null;
  if (template && Number(template[1]) > Number(current[1])) return true;
  const parse = (value: unknown) => typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value) ? value.split(".").map(Number) : null;
  const runtime = parse(project?.runtimeVersion), own = parse(CADRE_RUNTIME_VERSION)!;
  if (!runtime) return false;
  for (let index = 0; index < 3; index++) if (runtime[index] !== own[index]) return runtime[index]! > own[index]!;
  return false;
}
// Recognized only for read-only diagnostics and historical evidence.
export const LEGACY_RUNTIME_VERSIONS = ["3.8.0", "3.7.1", "3.7.0", "3.6.0", "3.5.1", "3.5.0", "3.4.0", "3.3.0"] as const;
export const LEGACY_TEMPLATE_SET_VERSIONS = ["v1", "v2", "v3", "v4"] as const;
