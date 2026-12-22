import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const lockUrl = new URL("../targets/mobile/pnpm-lock.yaml", import.meta.url);
const FLOOR = [5, 0, 1];

function versionsOf(lock, name) {
  const found = new Set();
  for (const line of lock.split("\n")) {
    const match = /^ {2}'?(?:[^@\s']+\/)?([^@\s']+)@(\d+\.\d+\.\d+)[^:]*'?:\s*$/.exec(line);
    if (match && match[1] === name) found.add(match[2]);
  }
  return [...found];
}

function atOrAbove(version, floor) {
  const parts = version.split(".").map(Number);
  for (let i = 0; i < floor.length; i += 1) {
    if (parts[i] !== floor[i]) return parts[i] > floor[i];
  }
  return true;
}

test("every plist copy is at or above 5.0.1", () => {
  const versions = versionsOf(readFileSync(lockUrl, "utf8"), "plist");
  assert.ok(versions.length > 0, "plist is expected in the mobile lockfile");
  for (const version of versions) {
    assert.ok(atOrAbove(version, FLOOR), `plist@${version} is below 5.0.1`);
  }
});
