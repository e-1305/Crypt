import { type Limb, UNKNOWN_VERSION, compareLimbs, limbKey } from "./types.js";

export class LockfileError extends Error {}
/** The lockfile is over a size cap. Nothing was parsed, so nothing is drawn. */
export class LockfileTooLargeError extends LockfileError {}

export const MAX_LOCKFILE_CHARS = 20 * 1024 * 1024;
export const MAX_LOCKFILE_PACKAGES = 20_000;

const NM = "node_modules/";

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function parsePackageLock(text: string, manifest: string): Limb[] {
  if (text.length > MAX_LOCKFILE_CHARS) {
    throw new LockfileTooLargeError(`${manifest}: larger than the ${MAX_LOCKFILE_CHARS / 1024 / 1024} MB cap, so nothing was parsed`);
  }
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new LockfileError(`${manifest}: invalid JSON`);
  }
  if (!isObj(doc)) throw new LockfileError(`${manifest}: not an object`);
  const v = doc.lockfileVersion;
  if ((v !== 2 && v !== 3) || !isObj(doc.packages)) {
    throw new LockfileError(`${manifest}: unsupported lockfileVersion (need 2 or 3)`);
  }
  const root = isObj(doc.packages[""]) ? (doc.packages[""] as Record<string, unknown>) : {};
  const direct = new Set<string>();
  for (const f of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    if (isObj(root[f])) for (const n of Object.keys(root[f] as object)) direct.add(n);
  }
  const entries = Object.entries(doc.packages);
  if (entries.length > MAX_LOCKFILE_PACKAGES) {
    throw new LockfileTooLargeError(`${manifest}: more than the ${MAX_LOCKFILE_PACKAGES} package cap, so nothing was parsed`);
  }
  const byKey = new Map<string, Limb>();
  for (const [path, raw] of entries) {
    if (path === "" || !isObj(raw) || raw.link === true) continue;
    if (typeof raw.version !== "string" || raw.version === "") continue;
    const idx = path.lastIndexOf(NM);
    const derived = idx >= 0 ? path.slice(idx + NM.length) : "";
    const name = typeof raw.name === "string" && raw.name !== "" ? raw.name : derived;
    if (name === "") continue;
    const topLevel = path === NM + derived && path.indexOf(NM) === path.lastIndexOf(NM);
    const limb: Limb = {
      ecosystem: "npm",
      name,
      version: raw.version,
      direct: topLevel && direct.has(name),
      manifest,
    };
    const key = limbKey(limb);
    const prev = byKey.get(key);
    if (prev) prev.direct = prev.direct || limb.direct;
    else byKey.set(key, limb);
  }
  return [...byKey.values()].sort(compareLimbs);
}

const YARN_V1_HEADER = "# yarn lockfile v1";

/** Package name of one yarn descriptor: `lodash@^4`, `@scope/pkg@^1`, or an alias `alias@npm:real@^2` (the real name wins). */
function yarnDescriptorName(desc: string): string {
  const npmAlias = desc.indexOf("@npm:");
  if (npmAlias > 0) return yarnDescriptorName(desc.slice(npmAlias + 5));
  const at = desc.lastIndexOf("@");
  return at > 0 ? desc.slice(0, at) : desc;
}

function unquote(s: string): string {
  const t = s.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

/**
 * yarn classic (v1) lockfile. Each top-level key lists one or more descriptors
 * (`a@^1, a@^1.2`) that resolve to one `version`. A limb is direct when one of
 * its descriptors is exactly `name@range` from package.json. Without package.json
 * every limb is transitive. Yarn Berry (v2+) is refused, never read as empty.
 * The first stub (#371) was contributed by Aadithya-kl.
 */
export function parseYarnLock(text: string, manifest: string, packageJson: string | null = null): Limb[] {
  if (text.length > MAX_LOCKFILE_CHARS) {
    throw new LockfileTooLargeError(`${manifest}: larger than the ${MAX_LOCKFILE_CHARS / 1024 / 1024} MB cap, so nothing was parsed`);
  }
  if (/^__metadata:/m.test(text)) {
    throw new LockfileError(`${manifest}: Yarn Berry (v2 or newer) is not supported yet, only yarn classic v1`);
  }
  if (!text.includes(YARN_V1_HEADER)) {
    throw new LockfileError(`${manifest}: not a yarn v1 lockfile (missing "${YARN_V1_HEADER}")`);
  }
  const directDescriptors = new Set<string>();
  if (packageJson !== null) {
    let pkg: unknown;
    try {
      pkg = JSON.parse(packageJson);
    } catch {
      throw new LockfileError(`${manifest}: package.json next to it is not valid JSON`);
    }
    if (isObj(pkg)) {
      for (const f of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
        const deps = pkg[f];
        if (!isObj(deps)) continue;
        for (const [n, range] of Object.entries(deps)) if (typeof range === "string") directDescriptors.add(`${n}@${range}`);
      }
    }
  }
  const byKey = new Map<string, Limb>();
  let entries = 0;
  let descriptors: string[] | null = null;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (line === "" || line.startsWith("#")) continue;
    if (!line.startsWith(" ")) {
      // A new entry: `"a@^1", a@^1.2:`
      if (!line.endsWith(":")) throw new LockfileError(`${manifest}: unexpected line outside an entry`);
      descriptors = line.slice(0, -1).split(",").map(unquote).filter((d) => d !== "");
      if (descriptors.length === 0) throw new LockfileError(`${manifest}: an entry has no package name`);
      if (++entries > MAX_LOCKFILE_PACKAGES) {
        throw new LockfileTooLargeError(`${manifest}: more than the ${MAX_LOCKFILE_PACKAGES} package cap, so nothing was parsed`);
      }
      continue;
    }
    const m = /^ {2}version:? +(.+)$/.exec(line);
    if (!m || descriptors === null) continue;
    const version = unquote(m[1]!);
    const name = yarnDescriptorName(descriptors[0]!);
    if (name === "" || version === "") continue;
    const limb: Limb = {
      ecosystem: "npm",
      name,
      version,
      direct: descriptors.some((d) => directDescriptors.has(d)),
      manifest,
    };
    const key = limbKey(limb);
    const prev = byKey.get(key);
    if (prev) prev.direct = prev.direct || limb.direct;
    else byKey.set(key, limb);
    descriptors = null;
  }
  if (entries > 0 && byKey.size === 0) throw new LockfileError(`${manifest}: no entry has a version`);
  return [...byKey.values()].sort(compareLimbs);
}

const PNPM_DEP_SECTIONS = new Set(["dependencies", "devDependencies", "optionalDependencies"]);

function unquoteYaml(s: string): string {
  const t = s.trim();
  return t.length >= 2 && ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) ? t.slice(1, -1) : t;
}

/** `/name@1.0.0(peer@2)` or `name@1.0.0` → name and version, or null for link:, file: and workspace: entries. */
function pnpmNameVersion(spec: string, fallbackName: string): { name: string; version: string } | null {
  let v = spec.startsWith("/") ? spec.slice(1) : spec;
  const paren = v.indexOf("(");
  if (paren >= 0) v = v.slice(0, paren);
  if (v === "" || /^(link|file|workspace|portal):/.test(v)) return null;
  const at = v.lastIndexOf("@");
  if (at > 0) return { name: v.slice(0, at), version: v.slice(at + 1) };
  return { name: fallbackName, version: v };
}

/**
 * pnpm-lock.yaml, lockfile versions 6 and 9. Packages come from the `packages:` keys
 * (`/name@1.0.0` in v6, `name@1.0.0` in v9, a peer suffix in parentheses is dropped).
 * Direct packages come from the root importer (`importers['.']` in v9, the top-level
 * dependency sections in v6). Only this shape of YAML is read: indentation and `key:` lines,
 * no YAML library. Any other lockfileVersion is refused, never read as empty.
 */
export function parsePnpmLock(text: string, manifest: string): Limb[] {
  if (text.length > MAX_LOCKFILE_CHARS) {
    throw new LockfileTooLargeError(`${manifest}: larger than the ${MAX_LOCKFILE_CHARS / 1024 / 1024} MB cap, so nothing was parsed`);
  }
  const ver = /^lockfileVersion:\s*['"]?(\d+)(?:\.\d+)?['"]?\s*$/m.exec(text)?.[1];
  if (ver !== "6" && ver !== "9") {
    throw new LockfileError(`${manifest}: unsupported lockfileVersion${ver ? ` ${ver}` : ""} (pnpm lockfile v6 and v9 only)`);
  }
  const v9 = ver === "9";
  const direct = new Set<string>();
  const byKey = new Map<string, Limb>();
  let entries = 0;
  // Path of keys by indentation level (2 spaces each): path[0] is the top-level section.
  const path: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "" || raw.trimStart().startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent % 2 !== 0) continue;
    const level = indent / 2;
    const line = raw.trim();
    const colon = line.endsWith(":") ? line.length - 1 : line.indexOf(": ");
    if (colon <= 0) continue;
    const key = unquoteYaml(line.slice(0, colon));
    const value = line.endsWith(":") ? "" : line.slice(colon + 2).trim();
    path.length = level;
    path[level] = key;
    if (path[0] === "packages" && level === 1) {
      if (++entries > MAX_LOCKFILE_PACKAGES) {
        throw new LockfileTooLargeError(`${manifest}: more than the ${MAX_LOCKFILE_PACKAGES} package cap, so nothing was parsed`);
      }
      const nv = pnpmNameVersion(key, "");
      if (nv === null || nv.name === "" || nv.version === "") continue;
      const limb: Limb = { ecosystem: "npm", name: nv.name, version: nv.version, direct: false, manifest };
      if (!byKey.has(limbKey(limb))) byKey.set(limbKey(limb), limb);
      continue;
    }
    // Root importer dependency: v9 importers > . > section > name > version, v6 section > name > version.
    const depAt = v9 ? 4 : 2;
    const inRoot = v9 ? path[0] === "importers" && path[1] === "." && PNPM_DEP_SECTIONS.has(path[2] ?? "") : PNPM_DEP_SECTIONS.has(path[0] ?? "");
    if (inRoot && level === depAt && key === "version" && value !== "") {
      const nv = pnpmNameVersion(unquoteYaml(value), path[depAt - 1] ?? "");
      if (nv !== null) direct.add(limbKey({ ecosystem: "npm", name: nv.name, version: nv.version }));
    }
  }
  if (byKey.size === 0) throw new LockfileError(`${manifest}: no packages found`);
  for (const [k, l] of byKey) if (direct.has(k)) l.direct = true;
  return [...byKey.values()].sort(compareLimbs);
}

export function normalizePypiName(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

const PINNED =
  /^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*==\s*([A-Za-z0-9][A-Za-z0-9._+!-]*)\s*(?:;[^#]*)?(?:\s#.*)?$/;
const NAMED = /^([A-Za-z0-9][A-Za-z0-9._-]*)/;

export function parseRequirements(text: string, manifest: string): Limb[] {
  const byKey = new Map<string, Limb>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#") || line.startsWith("-")) continue;
    const pinned = PINNED.exec(line);
    let name: string;
    let version = UNKNOWN_VERSION;
    if (pinned && !pinned[2]!.includes("*")) {
      name = pinned[1]!;
      version = pinned[2]!;
    } else {
      const named = NAMED.exec(line);
      if (!named || /^[a-z][a-z0-9+.-]*:/i.test(line)) continue;
      name = named[1]!;
    }
    const limb: Limb = { ecosystem: "PyPI", name: normalizePypiName(name), version, direct: true, manifest };
    byKey.set(limbKey(limb), limb);
  }
  return [...byKey.values()].sort(compareLimbs);
}
