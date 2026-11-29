// Pure: splits axe-core violations into blocking (serious, critical) and warnings (moderate, minor).
/** @param {{id:string,impact?:string|null,help:string,nodes:unknown[]}[]} violations */
export function splitViolations(violations) {
  const blocking = [];
  const warnings = [];
  for (const v of violations) (v.impact === "serious" || v.impact === "critical" ? blocking : warnings).push(v);
  return { blocking, warnings };
}
