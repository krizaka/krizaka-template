import assert from "node:assert/strict";
import test from "node:test";

import { allows, cachedLatest, rangesBehind } from "./check-krizaka-ranges.mjs";

const web = {
  label: "targets/web/apps/web/package.json",
  manifest: { dependencies: { "@krizaka/ui": "^3.54.0", react: "^19.0.0" } },
};
const latest = (versions) => async (name) => versions[name];

test("fails on a range behind the latest", async () => {
  const problems = await rangesBehind([web], latest({ "@krizaka/ui": "3.80.0" }));
  assert.equal(problems.length, 0);
  const behind = await rangesBehind(
    [{ label: web.label, manifest: { dependencies: { "@krizaka/ui": "^3.54.0" } } }],
    latest({ "@krizaka/ui": "4.0.0" }),
  );
  assert.deepEqual(behind, [`${web.label}: @krizaka/ui range "^3.54.0" excludes the latest 4.0.0`]);
});

test("passes on current ranges", async () => {
  assert.deepEqual(await rangesBehind([web], latest({ "@krizaka/ui": "3.54.2" })), []);
});

test("allows judges exact, caret and tilde ranges, zero majors included", () => {
  assert.equal(allows("^0.17.0", "0.18.0"), false);
  assert.equal(allows("^0.17.0", "0.17.9"), true);
  assert.equal(allows("~1.2.0", "1.3.0"), false);
  assert.equal(allows("0.4.0", "0.4.1"), false);
  assert.equal(allows("workspace:*", "1.0.0"), true);
});

test("the registry is read once per package", async () => {
  let calls = 0;
  const get = cachedLatest(async () => (calls++, "1.0.0"));
  await rangesBehind([web, web], get);
  assert.equal(calls, 1);
});
