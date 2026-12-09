import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

test("firestore.indexes.json declares all 37 spec indexes with density DENSE", () => {
  const indexesPath = path.join(ROOT, "firestore.indexes.json");
  const parsed = JSON.parse(fs.readFileSync(indexesPath, "utf8"));
  assert.ok(Array.isArray(parsed.indexes), "firestore.indexes.json must contain an indexes array");
  assert.equal(parsed.indexes.length, 37, `expected 37 dense indexes, found ${parsed.indexes.length}`);

  for (const [idx, indexDef] of parsed.indexes.entries()) {
    assert.equal(
      indexDef.density,
      "DENSE",
      `index #${idx + 1} (${indexDef.collectionGroup}) must specify density: "DENSE"`
    );
    assert.ok(
      Array.isArray(indexDef.fields) && indexDef.fields.length >= 1,
      `index #${idx + 1} must declare at least one field`
    );
  }

  const eventsCollectionGroupIndexes = parsed.indexes.filter(
    (entry) => entry.collectionGroup === "events" && entry.queryScope === "COLLECTION_GROUP"
  );
  assert.equal(
    eventsCollectionGroupIndexes.length,
    8,
    "expected 8 COLLECTION_GROUP indexes on events for report filter subsets (#30-#37)"
  );
});

test("zero forbidden patterns, retired v1 leftovers, or hardcoded secrets exist across src/, firestore.rules, and firestore.indexes.json", () => {
  const filesToScan = [
    ...walkFiles(path.join(ROOT, "src")),
    path.join(ROOT, "firestore.rules"),
    path.join(ROOT, "firestore.indexes.json")
  ];

  const forbiddenPatterns = [
    { name: "onSnapshot listener", regex: /\bonSnapshot\b/ },
    { name: "window.location.hash routing", regex: /window\.location\.hash/ },
    { name: "retired mazra3a-language key", regex: /mazra3a-language/ },
    { name: "retired VITE_ROOT_AUTH_EMAIL", regex: /VITE_ROOT_AUTH_EMAIL/ },
    { name: "hardcoded Firebase Web API key", regex: /AIza[0-9A-Za-z_-]{35}/ },
    { name: "hardcoded private key block", regex: /-----BEGIN (?:RSA )?PRIVATE KEY-----/ },
    { name: "hardcoded email address", regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
    { name: "hardcoded +02:00 / +03:00 offset", regex: /["'`][+-]0[23]:00["'`]/ },
    { name: "CSV export MIME/extension", regex: /text\/csv|\.csv\b/i }
  ];

  const violations = [];
  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, "utf8");
    const relPath = path.relative(ROOT, filePath);
    for (const rule of forbiddenPatterns) {
      const match = content.match(rule.regex);
      if (match) {
        violations.push(`${relPath}: matched ${rule.name} (${match[0]})`);
      }
    }
  }

  assert.deepEqual(violations, [], `Release-readiness static scan violations:\n${violations.join("\n")}`);
});

test("firestore.rules is tracked by git and not gitignored", () => {
  const tracked = execFileSync("git", ["ls-files", "--error-unmatch", "firestore.rules"], {
    cwd: ROOT,
    encoding: "utf8"
  }).trim();
  assert.equal(tracked, "firestore.rules");

  let isIgnored = false;
  try {
    execFileSync("git", ["check-ignore", "-q", "firestore.rules"], { cwd: ROOT });
    isIgnored = true;
  } catch (error) {
    // Exit status 1 means the path is NOT ignored (expected).
    assert.equal(error.status, 1, `unexpected git check-ignore status: ${error.status}`);
  }
  assert.equal(isIgnored, false, "firestore.rules must not be gitignored");
});
