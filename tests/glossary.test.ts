import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// #374: a plain glossary for newcomers, one short definition per term.
describe("glossary for learners", () => {
  const manual = readFileSync("docs/USER_MANUAL.md", "utf8");
  const start = manual.indexOf("## Glossary for learners");
  const section = manual.slice(start, manual.indexOf("\n## ", start + 5));
  const rows = section.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Term") && !l.startsWith("|---"));
  it("exists before How it works and README links it", () => {
    expect(start).toBeGreaterThan(-1);
    expect(start).toBeLessThan(manual.indexOf("## How it works"));
    expect(readFileSync("README.md", "utf8")).toContain("docs/USER_MANUAL.md#glossary-for-learners");
  });
  it("defines every required term in 25 words or fewer", () => {
    const terms = rows.map((r) => r.split("|")[1].trim());
    for (const t of ["Dependency", "Lockfile", "CVE", "OSV", "CISA KEV", "EPSS", "CODEOWNERS", "SLA", "Pull request", "Dry run"]) {
      expect(terms, t).toContain(t);
    }
    for (const r of rows) {
      const def = r.split("|")[2].trim();
      expect(def.split(/\s+/).length, def).toBeLessThanOrEqual(25);
    }
  });
});
