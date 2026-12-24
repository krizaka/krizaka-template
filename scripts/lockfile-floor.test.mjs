import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const lockUrl = new URL("../targets/mobile/pnpm-lock.yaml", import.meta.url);
const workspaceUrl = new URL("../targets/mobile/pnpm-workspace.yaml", import.meta.url);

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

function assertFloor(name, floor) {
  const versions = versionsOf(readFileSync(lockUrl, "utf8"), name);
  assert.ok(versions.length > 0, `${name} is expected in the mobile lockfile`);
  for (const version of versions) {
    assert.ok(atOrAbove(version, floor), `${name}@${version} is below ${floor.join(".")}`);
  }
}

function overridesOf(text, header) {
  const pairs = new Map();
  let inBlock = false;
  for (const raw of text.split("\n")) {
    if (raw.trimEnd() === header) inBlock = true;
    else if (inBlock && /^\S/.test(raw)) inBlock = false;
    else if (inBlock) {
      const match = /^\s+['"]?([^'":]+(?:[^'"]*?))['"]?:\s+['"]?([^'"#\s]+(?: [^'"#\s]+)*?)['"]?\s*(?:#.*)?$/.exec(raw);
      if (match) pairs.set(match[1], match[2]);
    }
  }
  return pairs;
}

test("every plist copy is at or above 5.0.1", () => assertFloor("plist", [5, 0, 1]));

test("every css-what copy is at or above 8.1.0", () => assertFloor("css-what", [8, 1, 0]));

test("every domutils copy is at or above 4.1.0", () => assertFloor("domutils", [4, 1, 0]));

test("every parse5 copy is at or above 8.1.1", () => assertFloor("parse5", [8, 1, 1]));

test("the mobile lockfile overrides match pnpm-workspace.yaml", () => {
  const fromLock = overridesOf(readFileSync(lockUrl, "utf8"), "overrides:");
  const fromWorkspace = overridesOf(readFileSync(workspaceUrl, "utf8"), "overrides:");
  assert.ok(fromWorkspace.size > 0, "pnpm-workspace.yaml is expected to hold overrides");
  assert.deepEqual([...fromLock].sort(), [...fromWorkspace].sort());
});
