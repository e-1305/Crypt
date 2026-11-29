import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { LockfileError, LockfileTooLargeError, MAX_LOCKFILE_CHARS, MAX_LOCKFILE_PACKAGES, parseYarnLock } from "../src/exhume/lockfile.js";

const V1 = "# yarn lockfile v1\n\n";

describe("yarn.lock v1 (#377)", () => {
  it("reads versions, dedupes several descriptors into one limb, and handles scoped and quoted keys", () => {
    const text = V1 + [
      '"@babel/code-frame@^7.0.0", "@babel/code-frame@^7.10.4":',
      '  version "7.12.13"',
      '  resolved "https://registry.yarnpkg.com/@babel/code-frame/-/code-frame-7.12.13.tgz"',
      "  dependencies:",
      '    "@babel/highlight" "^7.12.13"',
      "",
      "lodash@^4.17.15, lodash@^4.17.19:",
      '  version "4.17.21"',
      "",
      "lodash@^3.0.0:",
      '  version "3.10.1"',
      "",
      '"string-width-cjs@npm:string-width@^4.2.0":',
      '  version "4.2.3"',
      "",
    ].join("\n");
    const pkg = JSON.stringify({ dependencies: { lodash: "^4.17.15" }, devDependencies: { "@babel/code-frame": "^7.10.4" } });
    const limbs = parseYarnLock(text, "yarn.lock", pkg);
    expect(limbs.map((l) => `${l.name}@${l.version}:${l.direct}`)).toEqual([
      "@babel/code-frame@7.12.13:true",
      "lodash@3.10.1:false",
      "lodash@4.17.21:true",
      "string-width@4.2.3:false",
    ]);
    expect(limbs.every((l) => l.ecosystem === "npm" && l.manifest === "yarn.lock")).toBe(true);
  });

  it("without package.json every limb is transitive", () => {
    expect(parseYarnLock(V1 + 'a@^1:\n  version "1.0.0"\n', "yarn.lock").map((l) => l.direct)).toEqual([false]);
  });

  it("reads a real yarn v1 lockfile (uri-js) and matches package.json for direct", () => {
    const lock = readFileSync("tests/fixtures/yarn/uri-js.yarn.lock", "utf8");
    const pkg = readFileSync("tests/fixtures/yarn/uri-js.package.json", "utf8");
    const limbs = parseYarnLock(lock, "yarn.lock", pkg);
    const entries = (lock.match(/^\S.*:$/gm) ?? []).length;
    expect(limbs.length).toBeGreaterThan(300);
    expect(limbs.length).toBeLessThanOrEqual(entries);
    const p = JSON.parse(pkg) as Record<string, Record<string, string> | undefined>;
    const declared = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].reduce((n, f) => n + Object.keys(p[f] ?? {}).length, 0);
    expect(limbs.filter((l) => l.direct).length).toBe(declared);
  });

  it("refuses Yarn Berry, a missing v1 header, bad package.json and entries without a version", () => {
    expect(() => parseYarnLock('__metadata:\n  version: 6\n\n"a@npm:^1":\n  version: 1.0.0\n', "yarn.lock")).toThrow(/Yarn Berry/);
    expect(() => parseYarnLock('a@^1:\n  version "1.0.0"\n', "yarn.lock")).toThrow(/not a yarn v1 lockfile/);
    expect(() => parseYarnLock(V1 + 'a@^1:\n  version "1.0.0"\n', "yarn.lock", "{")).toThrow(/package.json/);
    expect(() => parseYarnLock(V1 + 'a@^1:\n  resolved "x"\n', "yarn.lock")).toThrow(/no entry has a version/);
  });

  it("keeps the npm caps", () => {
    expect(() => parseYarnLock(V1 + "x".repeat(MAX_LOCKFILE_CHARS), "yarn.lock")).toThrow(LockfileTooLargeError);
    const many = V1 + Array.from({ length: MAX_LOCKFILE_PACKAGES + 1 }, (_, i) => `p${i}@^1:\n  version "1.0.0"\n`).join("\n");
    expect(() => parseYarnLock(many, "yarn.lock")).toThrow(LockfileTooLargeError);
  });

  it("never crashes on arbitrary input: it parses or throws LockfileError", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), fc.boolean(), (body, header) => {
        try {
          const limbs = parseYarnLock((header ? V1 : "") + body, "yarn.lock");
          expect(Array.isArray(limbs)).toBe(true);
        } catch (e) {
          expect(e).toBeInstanceOf(LockfileError);
        }
      }),
      { numRuns: 2000 },
    );
  });
});

describe("web paste box reads a yarn-only repo (#377)", async () => {
  const { liveExhume } = await import("../src/web/live-exhume.js");
  const { limbKey } = await import("../src/exhume/types.js");
  const { feedSnapshotText } = await import("../scripts/build-site.js");
  const { parseFeedSnapshot } = await import("../src/web/feed-snapshot.js");
  const feeds = parseFeedSnapshot(feedSnapshotText(["fixtures/vulnerable-npm/feeds"]));
  const RAW = "https://raw.githubusercontent.com/acme/yarnish";
  const lock = readFileSync("tests/fixtures/yarn/uri-js.yarn.lock", "utf8");
  const pkg = readFileSync("tests/fixtures/yarn/uri-js.package.json", "utf8");
  const f = async (url: string) => {
    const body = url === `${RAW}/HEAD/yarn.lock` ? lock : url === `${RAW}/HEAD/package.json` ? pkg : null;
    const status = body === null ? 404 : 200;
    return { ok: status === 200, status, text: async () => body ?? "", json: async () => JSON.parse(body ?? "null") };
  };
  it("draws the creature from yarn.lock, marks direct from package.json, and offers no fix payload", async () => {
    const r = await liveExhume("https://github.com/acme/yarnish", { fetch: f, feeds, osv: async (ls) => new Map(ls.map((l) => [limbKey(l), []])), cacheFs: { read: () => null, write: () => {} } });
    expect(r.limbs.length).toBeGreaterThan(300);
    expect(r.limbs.some((l) => l.direct)).toBe(true);
    expect(r.owners.map((o) => o.manifest)).toEqual(["yarn.lock"]);
    expect(r.payloads).toEqual([]);
    expect(r.notes.join(" ")).toMatch(/yarn.lock is report only/);
  });
});
