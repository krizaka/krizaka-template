import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { displayOf, fill, generate, optionsOf, prove, targets, validate, walk } from "./krizaka-template.mjs";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "krizaka-template.mjs");
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

test("fill replaces both placeholders everywhere", () => {
  assert.equal(fill("__PRODUCT__ and __Product__ and __PRODUCT__", "demo", "Demo"), "demo and Demo and demo");
});

test("fill also replaces the forms Prettier writes in markdown prose", () => {
  assert.equal(fill("# **Product** site of **PRODUCT**", "demo", "Demo"), "# Demo site of demo");
});

test("validate refuses a bad slug and a bad display name", () => {
  assert.throws(() => validate("Bad-Slug", "Demo"), /slug/);
  assert.throws(() => validate("demo", 'a "quoted" name'), /display/);
  validate("demo", "Demo");
});

test("displayOf capitalises the slug", () => {
  assert.equal(displayOf("myproduct"), "Myproduct");
});

test("every target declares its options as data", () => {
  const found = targets();
  assert.ok(found.includes("web"), "web target exists");
  assert.ok(found.includes("desktop"), "desktop target exists");
  assert.ok(found.includes("mobile"), "mobile target exists");
  for (const t of found) {
    const options = optionsOf(t);
    assert.equal(typeof options.description, "string", `${t}: description`);
    assert.ok(Array.isArray(options.check) && options.check.length > 0, `${t}: check commands`);
    for (const command of options.check)
      assert.ok(Array.isArray(command) && command.length > 0, `${t}: a check command is argv`);
    assert.ok(Array.isArray(options.next) && options.next.length > 0, `${t}: next steps`);
    for (const extension of options.binaryExtensions)
      assert.ok(extension.startsWith("."), `${t}: extension ${extension}`);
  }
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "krizaka-template-fixture-"));
  mkdirSync(join(root, "base", "deep"), { recursive: true });
  mkdirSync(join(root, "targets", "t1"), { recursive: true });
  writeFileSync(join(root, "base", "shared.txt"), "base of __Product__");
  writeFileSync(join(root, "base", "deep", "kept.txt"), "kept");
  writeFileSync(join(root, "base", "overridden.txt"), "from base");
  writeFileSync(join(root, "targets", "t1", "overridden.txt"), "from target __PRODUCT__");
  writeFileSync(join(root, "targets", "t1", "logo.png"), "__PRODUCT__ stays");
  writeFileSync(
    join(root, "targets", "t1", "template.json"),
    JSON.stringify({ description: "t1", binaryExtensions: [".png"], check: [["true"]], next: ["go"] }),
  );
  return root;
}

test("generate merges base and target, fills text files and skips binaries", () => {
  const root = fixtureRoot();
  const dir = mkdtempSync(join(tmpdir(), "krizaka-template-out-"));
  const { out } = generate({ slug: "demo", display: "Demo", target: "t1", dir, root });
  assert.equal(readFileSync(join(out, "shared.txt"), "utf8"), "base of Demo");
  assert.equal(readFileSync(join(out, "deep", "kept.txt"), "utf8"), "kept");
  assert.equal(readFileSync(join(out, "overridden.txt"), "utf8"), "from target demo", "the target wins on a conflict");
  assert.equal(readFileSync(join(out, "logo.png"), "utf8"), "__PRODUCT__ stays", "binary extensions are not filled");
  assert.ok(!existsSync(join(out, "template.json")), "the options file is not copied");
  assert.throws(() => generate({ slug: "demo", target: "t1", dir, root }), /already exists/);
});

test("generate refuses an unknown target", () => {
  const root = fixtureRoot();
  assert.throws(
    () => generate({ slug: "demo", target: "nope", dir: mkdtempSync(join(tmpdir(), "kt-")), root }),
    /unknown target/,
  );
});

for (const target of targets()) {
  test(`generate(${target}) leaves no placeholder in the project's package.json`, () => {
    const dir = mkdtempSync(join(tmpdir(), `krizaka-template-real-${target}-`));
    const { out } = generate({ slug: "sample", display: "Sample", target, dir });
    const manifest = readFileSync(join(out, "package.json"), "utf8");
    assert.ok(!manifest.includes("__PRODUCT__") && !manifest.includes("__Product__"), "placeholders are filled");
    assert.ok(existsSync(join(out, "LICENSE")), "the shared base ships the licence");
    assert.ok(!existsSync(join(out, "template.json")), "the options file stays in the template");
  });
}

test("a target that is not in the listing never reaches a path", () => {
  assert.throws(() => optionsOf("../base"), /unknown target/);
  assert.throws(() => prove("../../etc"), /unknown target/);
});

test("walk lists every file of a tree, nested ones included", () => {
  const root = fixtureRoot();
  const found = walk(join(root, "base")).map((p) => p.slice(root.length + 1));
  assert.deepEqual(found.sort(), ["base/deep/kept.txt", "base/overridden.txt", "base/shared.txt"]);
});

test("prove generates a sample, runs the declared checks and returns its folder", () => {
  const root = fixtureRoot();
  const out = prove("t1", mkdtempSync(join(tmpdir(), "kt-prove-")), root);
  assert.ok(existsSync(join(out, "shared.txt")));
});

test("prove fails when a declared check fails", () => {
  const root = fixtureRoot();
  const file = join(root, "targets", "t1", "template.json");
  writeFileSync(file, JSON.stringify({ description: "t1", binaryExtensions: [], check: [["false"]], next: ["go"] }));
  assert.throws(() => prove("t1", mkdtempSync(join(tmpdir(), "kt-prove-")), root), /failed in/);
});

test("cli list prints every target with its description", () => {
  const result = cli("list");
  assert.equal(result.status, 0);
  for (const t of targets()) assert.match(result.stdout, new RegExp(`^${t} — `, "m"));
});

test("cli new generates a project and prints the next steps", () => {
  const dir = mkdtempSync(join(tmpdir(), "kt-cli-"));
  const result = cli("new", "demo", "--target", "mobile", "--dir", dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /is ready \(\d+ files filled\)\. Next:/);
  assert.ok(existsSync(join(dir, "demo", "package.json")));
});

test("cli refuses a missing argument, an unknown command and an unknown target with exit 2", () => {
  for (const args of [["new"], ["new", "demo"], ["prove"], ["prove", "nope"], ["nope"], []]) {
    const result = cli(...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.notEqual(result.stderr, "");
  }
});

test("pnpm test and coverage run every test file of bin/ and scripts/", () => {
  const root = join(dirname(CLI), "..");
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const dir of ["bin", "scripts"]) {
    const files = readdirSync(join(root, dir)).filter((name) => name.endsWith(".test.mjs"));
    for (const script of [scripts.test, scripts.coverage]) {
      const missed = files.filter(
        (file) => !script.includes(`${dir}/${file}`) && !script.includes(`${dir}/*.test.mjs`),
      );
      assert.deepEqual(missed, [], `${dir}/: not run by « ${script.slice(0, 40)}… »`);
    }
  }
});

test("a target on pnpm 12 or later keeps its pnpm settings out of package.json, where that pnpm ignores them", () => {
  const root = join(dirname(CLI), "..");
  for (const target of targets(root)) {
    const manifest = JSON.parse(readFileSync(join(root, "targets", target, "package.json"), "utf8"));
    const major = Number((manifest.packageManager ?? "").split("@")[1]?.split(".")[0] ?? 0);
    if (major < 12) continue;
    assert.equal(
      manifest.pnpm,
      undefined,
      `targets/${target}: pnpm@${major} ignores the pnpm field; use pnpm-workspace.yaml`,
    );
  }
});

test("the root test script runs every test file of bin and scripts", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts;
  for (const dir of ["bin", "scripts"]) {
    const hasTests = readdirSync(join(root, dir)).some((name) => name.endsWith(".test.mjs"));
    if (!hasTests) continue;
    assert.ok(scripts.test.includes(`${dir}/*.test.mjs`), `test does not run ${dir}/*.test.mjs`);
    assert.ok(scripts.coverage.includes(`${dir}/*.test.mjs`), `coverage does not run ${dir}/*.test.mjs`);
  }
});
