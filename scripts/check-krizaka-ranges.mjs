#!/usr/bin/env node
// Fails when an @krizaka/* range of a target manifest excludes the latest published version.
// The registry is passed in (one request per package, cached), so the tests never touch the network.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { targets } from "../bin/krizaka-template.mjs";

const REGISTRY = "https://registry.npmjs.org";
const TIMEOUT_MS = 10_000;
const SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

function parseVersion(text) {
  const parts = text.split(".").map(Number);
  return parts.length === 3 && parts.every(Number.isInteger) ? parts : null;
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// The first version a caret or tilde range no longer allows.
function upperBound(op, [major, minor, patch]) {
  if (op === "~") return [major, minor + 1, 0];
  if (major > 0) return [major + 1, 0, 0];
  return minor > 0 ? [0, minor + 1, 0] : [0, 0, patch + 1];
}

/** True when `range` (exact, ^x.y.z or ~x.y.z) allows `version`. Any other range form is not judged: it is allowed. */
export function allows(range, version) {
  const op = range[0] === "^" || range[0] === "~" ? range[0] : "";
  const low = parseVersion(range.slice(op.length));
  const latest = parseVersion(version);
  if (low === null || latest === null) return true;
  if (op === "") return compare(low, latest) === 0;
  return compare(latest, low) >= 0 && compare(latest, upperBound(op, low)) < 0;
}

export function krizakaRanges(manifest) {
  const found = [];
  for (const section of SECTIONS)
    for (const [name, range] of Object.entries(manifest[section] ?? {}))
      if (name.startsWith("@krizaka/")) found.push({ name, range });
  return found;
}

/** `manifests` is [{ label, manifest }]; `latestOf(name)` resolves the latest published version. Returns the problems. */
export async function rangesBehind(manifests, latestOf) {
  const problems = [];
  for (const { label, manifest } of manifests) {
    for (const { name, range } of krizakaRanges(manifest)) {
      const latest = await latestOf(name);
      if (!allows(range, latest)) problems.push(`${label}: ${name} range "${range}" excludes the latest ${latest}`);
    }
  }
  return problems;
}

export function cachedLatest(fetchLatest) {
  const cache = new Map();
  return (name) => {
    if (!cache.has(name)) cache.set(name, fetchLatest(name));
    return cache.get(name);
  };
}

async function fetchLatestFromRegistry(name) {
  const response = await fetch(`${REGISTRY}/${name.replace("/", "%2F")}/latest`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`registry answered ${response.status} for ${name}`);
  return (await response.json()).version;
}

function manifestsOf(root) {
  const found = [];
  for (const target of targets(root)) {
    const dir = join(root, "targets", target);
    const dirs = [dir, ...workspaceDirs(dir)];
    for (const d of dirs) {
      const file = join(d, "package.json");
      if (existsSync(file))
        found.push({ label: file.slice(root.length + 1), manifest: JSON.parse(readFileSync(file, "utf8")) });
    }
  }
  return found;
}

function workspaceDirs(dir) {
  return ["apps", "packages"]
    .map((name) => join(dir, name))
    .filter((p) => existsSync(p))
    .flatMap((p) => readdirSync(p).map((child) => join(p, child)));
}

async function main() {
  const root = join(import.meta.dirname, "..");
  const problems = await rangesBehind(manifestsOf(root), cachedLatest(fetchLatestFromRegistry));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("every @krizaka range includes its latest published version");
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) await main();
