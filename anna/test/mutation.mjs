// Mutation audit — same operators as tests/mutation.test.ts, run against
// the Anna bundle gate so both implementations prove the same detection
// power. Fails on any escape or wrong-kind catch.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { auditBriefing } from "../bundle/gate.js";
import {
  formatMutationReport,
  runMutationAudit,
} from "../../tests/mutation-operators.mjs";

const cases = JSON.parse(
  readFileSync(new URL("../../tests/gate-cases.json", import.meta.url), "utf8"),
);

const report = runMutationAudit(cases, auditBriefing);
console.log(formatMutationReport(report));

test("negative control: unmutated baselines still pass", () => {
  assert.deepEqual(report.controlFailures, []);
});

test("no mutant escapes the gate", () => {
  assert.equal(report.escapedTotal, 0);
});

test("every catch is for the operator's own finding kind", () => {
  assert.equal(report.wrongKindTotal, 0);
});
