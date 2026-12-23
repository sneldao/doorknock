import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { auditBriefing } from "@/lib/gate";
import {
  formatMutationReport,
  runMutationAudit,
} from "./mutation-operators.mjs";

// Mutation audit — the gate's detection power measured, not assumed
// (DappSentinel pattern: mistakes the gate was never tuned for, exact
// counts). Every mutant derived from a passing baseline must be rejected
// for its operator's own finding kind. An escape is a detection gap and
// fails this suite; a wrong-kind rejection is reported in the output.
// The same operators run against the Anna bundle in anna/test/mutation.mjs.

const cases = JSON.parse(
  readFileSync(new URL("./gate-cases.json", import.meta.url), "utf8"),
);

describe("mutation audit — detection power of the web gate", () => {
  const report = runMutationAudit(cases, auditBriefing);
  console.log(formatMutationReport(report));

  test("negative control: unmutated baselines still pass", () => {
    expect(report.controlFailures).toEqual([]);
  });

  test("no mutant escapes the gate", () => {
    expect(report.escapedTotal).toBe(0);
  });

  test("every catch is for the operator's own finding kind", () => {
    expect(report.wrongKindTotal).toBe(0);
  });
});
