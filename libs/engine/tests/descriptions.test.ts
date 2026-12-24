import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

const read = (file: string) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const files = fs.readdirSync(new URL("../data/", import.meta.url));

// The originals are kept as hashes beside this test, so that the extension does not carry them.
for (const set of ["symbol-descriptions", "builtin-descriptions"]) test(`every translation of ${set}.json is of the English text of now`, () => {
  const english: Record<string, string> = read(`../data/${set}.json`);
  const originals: Record<string, Record<string, string>> = read(`${set}.originals.json`);
  const languages = files.filter((name) => name.startsWith(`${set}.`) && name !== `${set}.json`).map((name) => name.slice(set.length + 1, -".json".length));
  assert.deepEqual(Object.keys(originals).sort(), languages.sort());
  for (const language of languages) {
    const translated: Record<string, string> = read(`../data/${set}.${language}.json`);
    const names = Object.keys(translated);
    assert.deepEqual(names.filter((name) => !Object.hasOwn(english, name)), [], `${language}: names without an English description`);
    assert.deepEqual(names.filter((name) => !translated[name].trim()), [], `${language}: empty translations`);
    assert.deepEqual(Object.keys(originals[language]).filter((name) => !Object.hasOwn(translated, name)), [], `${language}: originals of no translation`);
    const changed = names.map((name) => [name, createHash("sha256").update(english[name]).digest("hex").slice(0, 8)]).filter(([name, hash]) => originals[language][name] !== hash);
    assert.equal(changed.length, 0, `${language}: check these translations against the English text, then put the lines into ${set}.originals.json:\n${changed.map(([name, hash]) => `    "${name}": "${hash}",`).join("\n")}`);
  }
});
