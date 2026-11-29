import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { splitViolations } from "../scripts/ci/axe-filter.mjs";

// #380: axe-core runs on every page in CI; serious and critical violations fail the job.
describe("axe gate", () => {
  it("blocks serious and critical, warns on moderate and minor", () => {
    const v = (impact: string | null) => ({ id: impact ?? "none", impact, help: "", nodes: [] });
    const r = splitViolations([v("critical"), v("serious"), v("moderate"), v("minor"), v(null)]);
    expect(r.blocking.map((x: { id: string }) => x.id)).toEqual(["critical", "serious"]);
    expect(r.warnings.map((x: { id: string }) => x.id)).toEqual(["moderate", "minor", "none"]);
  });
  it("runs in the visual-qa CI job on all eight pages", () => {
    expect(readFileSync(".github/workflows/ci.yml", "utf8")).toContain("node scripts/ci/axe.mjs");
    const s = readFileSync("scripts/ci/axe.mjs", "utf8");
    for (const p of ["?theatre=2d", "for-teams.html", "manual.html", "war-room.html", "graveyard/graveyard.html", "autopsy.html", "404.html"]) expect(s).toContain(p);
  });
  it("external links name their visible text first (WCAG 2.5.3, label in name)", () => {
    for (const f of ["web/index.html", "web/for-teams.html"]) {
      const html = readFileSync(f, "utf8");
      for (const m of html.matchAll(/<a\b[^>]*aria-label="([^"]*)"[^>]*>([^<]+)<\/a>/g)) {
        expect(m[1]!.startsWith(m[2]!.trim()), `${f}: "${m[1]}" vs "${m[2]}"`).toBe(true);
      }
    }
  });
  it("the scrollable plate can be reached by keyboard", () => {
    expect(readFileSync("web/index.html", "utf8")).toMatch(/<pre id="plate"[^>]*tabindex="0"/);
  });
});
