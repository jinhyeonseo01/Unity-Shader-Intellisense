// Unity's text serialization ("Force Text"): the YAML subset Unity writes for
// assets and project settings. A file is a list of objects, each a document
// `--- !u!<class id> &<file id>` whose one key is the class name. Values are
// block maps, block lists (Unity writes a list at its key's indentation),
// flow maps and lists that Unity may wrap onto more lines, and scalars, kept
// as strings for the reader to convert.
import { isRecord } from "./files";

export type YamlValue = string | YamlValue[] | YamlMap;
export type YamlMap = { [key: string]: YamlValue };

export type UnityObject = { classId: number; fileId: string; className: string; fields: YamlMap };

type Line = { indent: number; text: string };

const DOCUMENT = /^--- !u!(\d+) &(-?\d+)/;

/** The objects of a Unity file, or null when the file is not text-serialized (binary). */
export function parseUnityYaml(text: string): UnityObject[] | null {
  if (!text.startsWith("%YAML")) return null;
  const objects: UnityObject[] = [];
  let header: RegExpExecArray | null = null;
  let body: Line[] = [];
  const close = () => {
    const [classLine, ...lines] = body;
    if (!header || !classLine) return;
    const fields = lines.length > 0 ? parseBlock(lines, 0)[0] : {};
    objects.push({ classId: Number(header[1]), fileId: header[2], className: classLine.text.replace(/:$/, ""), fields: isMap(fields) ? fields : {} });
  };
  for (const line of logicalLines(text)) {
    const next = line.indent === 0 ? DOCUMENT.exec(line.text) : null;
    if (next) {
      close();
      header = next;
      body = [];
    } else if (header && !line.text.startsWith("%")) {
      body.push(line);
    }
  }
  close();
  return objects;
}

/** An object of a Unity file from the JSON of EditorJsonUtility, with the values as the file would have them; null for other text. */
export function parseUnityJson(fileId: string, script: string, json: string): UnityObject | null {
  let read: unknown;
  try {
    // A file ID can exceed JavaScript's safe integer range.
    read = JSON.parse(json.replace(/"fileID":(-?\d+)/g, '"fileID":"$1"'));
  } catch {
    return null;
  }
  const [entry] = isRecord(read) ? Object.entries(read) : [];
  const fields = entry && yamlValue(entry[1]);
  if (!isMap(fields)) return null;
  // The JSON leaves the class number out, which nothing here needs.
  return { classId: 0, fileId, className: entry[0], fields: script ? { ...fields, m_Script: { fileID: "11500000", guid: script, type: "3" } } : fields };
}

function yamlValue(value: unknown): YamlValue {
  if (typeof value === "boolean") return value ? "1" : "0";
  if (Array.isArray(value)) {
    const pairs = value.filter((item) => isRecord(item) && "first" in item && "second" in item) as { first: unknown; second: unknown }[];
    return pairs.length && pairs.length === value.length
      ? Object.fromEntries(pairs.map(({ first, second }) => [String(first), yamlValue(second)])) : value.map(yamlValue);
  }
  if (!isRecord(value)) return String(value ?? "");
  // A reference to nothing.
  if (value.instanceID === 0) return { fileID: "0" };
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, yamlValue(item)]));
}

export const isMap = (value: YamlValue | undefined): value is YamlMap => typeof value === "object" && !Array.isArray(value);

/** The GUID of the C# script an object is of. */
export const scriptOf = ({ fields }: UnityObject) => (isMap(fields.m_Script) ? fields.m_Script.guid : undefined);

/** The objects of a file that a list of references in it names. */
export function listedObjects(objects: readonly UnityObject[], references: YamlValue | undefined): UnityObject[] {
  const listed = new Set((Array.isArray(references) ? references : []).map((item) => (isMap(item) ? item.fileID : undefined)));
  return objects.filter(({ fileId }) => listed.has(fileId));
}

export function unityGuid(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{32}$/i.test(value) ? value.toLowerCase() : null;
}

// A Unity file ID can exceed JavaScript's safe integer range.
export function isUnityFileId(value: unknown): value is string {
  return typeof value === "string" && /^-?\d+$/.test(value);
}

export function metaGuid(text: string): string | null {
  const entries = [...text.matchAll(/^guid:[ \t]*([^\s]+)[ \t]*\r?$/gm)];
  return entries.length === 1 ? unityGuid(entries[0][1]) : null;
}

// Lines with their indentation; a flow map or list Unity wrapped is one line.
function logicalLines(text: string): Line[] {
  const lines: Line[] = [];
  let open = 0;
  for (const raw of text.split(/\r?\n/)) {
    const content = raw.trimStart();
    if (content === "") continue;
    if (open > 0) lines[lines.length - 1].text += ` ${content.trimEnd()}`;
    else lines.push({ indent: raw.length - content.length, text: content.trimEnd() });
    open = Math.max(0, open + bracketDepth(content));
  }
  return lines;
}

function bracketDepth(text: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (const char of text) {
    if (quote) quote = char === quote ? null : quote;
    else if (char === "'" || char === "\"") quote = char;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") depth--;
  }
  return depth;
}

const isItem = (text: string) => text === "-" || text.startsWith("- ");

function splitEntry(text: string): [string, string] | null {
  const colon = text.indexOf(": ");
  if (colon > 0) return [text.slice(0, colon), text.slice(colon + 2).trim()];
  return text.endsWith(":") ? [text.slice(0, -1), ""] : null;
}

// The block that starts at `start`: a list if its first line is an item, else
// a map. Lines deeper than the block that belong to no key (a scalar Unity
// wrapped) are skipped.
function parseBlock(lines: Line[], start: number): [YamlValue, number] {
  const indent = lines[start].indent;
  let i = start;
  if (isItem(lines[i].text)) {
    const items: YamlValue[] = [];
    while (i < lines.length && lines[i].indent >= indent) {
      if (lines[i].indent > indent) {
        i++;
        continue;
      }
      if (!isItem(lines[i].text)) break;
      const rest = lines[i].text.slice(1).trimStart();
      if (rest !== "" && !rest.startsWith("{") && !rest.startsWith("[") && splitEntry(rest)) {
        // `- key: value`: a map whose first key follows the dash.
        lines[i] = { indent: indent + 2, text: rest };
        const [item, next] = parseBlock(lines, i);
        items.push(item);
        i = next;
      } else {
        i++;
        if (rest !== "") items.push(parseFlow(rest));
        else if (i < lines.length && lines[i].indent > indent) {
          const [item, next] = parseBlock(lines, i);
          items.push(item);
          i = next;
        } else items.push("");
      }
    }
    return [items, i];
  }
  const map: YamlMap = {};
  while (i < lines.length && lines[i].indent >= indent) {
    const entry = lines[i].indent === indent ? splitEntry(lines[i].text) : null;
    if (lines[i].indent === indent && isItem(lines[i].text)) break;
    i++;
    if (!entry) continue;
    const [key, value] = entry;
    if (value !== "") map[key] = parseFlow(value);
    else if (i < lines.length && (lines[i].indent > indent || (lines[i].indent === indent && isItem(lines[i].text)))) {
      const [child, next] = parseBlock(lines, i);
      map[key] = child;
      i = next;
    } else map[key] = "";
  }
  return [map, i];
}

function parseFlow(text: string): YamlValue {
  const cursor = { text, at: 0 };
  return text.startsWith("{") || text.startsWith("[") ? flowValue(cursor, "") : unquote(text);
}

type Cursor = { text: string; at: number };

// A flow value up to one of `ends` (or the end of the text).
function flowValue(cursor: Cursor, ends: string): YamlValue {
  skipSpaces(cursor);
  const open = cursor.text[cursor.at];
  if (open === "{" || open === "[") {
    cursor.at++;
    const close = open === "{" ? "}" : "]";
    const map: YamlMap = {};
    const list: YamlValue[] = [];
    for (;;) {
      skipSpaces(cursor);
      if (cursor.at >= cursor.text.length) break;
      if (cursor.text[cursor.at] === close) {
        cursor.at++;
        break;
      }
      if (open === "{") {
        const colon = cursor.text.indexOf(":", cursor.at);
        if (colon < 0) break;
        const key = cursor.text.slice(cursor.at, colon).trim();
        cursor.at = colon + 1;
        map[key] = flowValue(cursor, `,${close}`);
      } else {
        list.push(flowValue(cursor, `,${close}`));
      }
      skipSpaces(cursor);
      if (cursor.text[cursor.at] === ",") cursor.at++;
    }
    return open === "{" ? map : list;
  }
  let end = cursor.at;
  let quote: string | null = null;
  for (; end < cursor.text.length; end++) {
    const char = cursor.text[end];
    if (quote) quote = char === quote ? null : quote;
    else if (char === "'" || char === "\"") quote = char;
    else if (ends.includes(char)) break;
  }
  const scalar = unquote(cursor.text.slice(cursor.at, end).trim());
  cursor.at = end;
  return scalar;
}

function skipSpaces(cursor: Cursor): void {
  while (cursor.text[cursor.at] === " ") cursor.at++;
}

function unquote(text: string): string {
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  if (text.length >= 2 && text.startsWith("\"") && text.endsWith("\"")) return text.slice(1, -1).replace(/\\(.)/g, "$1");
  return text;
}
