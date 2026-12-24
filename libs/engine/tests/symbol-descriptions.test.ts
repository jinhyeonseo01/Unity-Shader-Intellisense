import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

const read = (file: string) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"));
const languages = fs.readdirSync(new URL("../data/", import.meta.url)).flatMap((name) => /^symbol-descriptions\.(.+)\.json$/.exec(name)?.[1] ?? []);

// The originals are kept as hashes beside this test, so that the extension does not carry them.
test("every translated description is of the English text of now", () => {
  const english: Record<string, string> = read("../data/symbol-descriptions.json");
  const originals: Record<string, Record<string, string>> = read("symbol-descriptions.originals.json");
  assert.deepEqual(Object.keys(originals).sort(), languages.sort());
  for (const language of languages) {
    const translated: Record<string, string> = read(`../data/symbol-descriptions.${language}.json`);
    const names = Object.keys(translated);
    assert.deepEqual(names.filter((name) => !Object.hasOwn(english, name)), [], `${language}: names without an English description`);
    assert.deepEqual(names.filter((name) => !translated[name].trim()), [], `${language}: empty translations`);
    assert.deepEqual(Object.keys(originals[language]).filter((name) => !Object.hasOwn(translated, name)), [], `${language}: originals of no translation`);
    const changed = names.map((name) => [name, createHash("sha256").update(english[name]).digest("hex").slice(0, 8)]).filter(([name, hash]) => originals[language][name] !== hash);
    assert.equal(changed.length, 0, `${language}: check these translations against the English text, then put the lines into symbol-descriptions.originals.json:\n${changed.map(([name, hash]) => `    "${name}": "${hash}",`).join("\n")}`);
  }
});
