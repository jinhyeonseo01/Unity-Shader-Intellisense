// The shaders Unity makes of Shader Graphs, which are in no file of the
// project. The Unity editor gives the code of one when it is needed, the
// server holds it as a file of its own, and the editor shows it as a read-only
// document. Without a connected editor the document has what the graph's own
// file says of the shader.
import { fileURLToPath } from "node:url";
import { formattedText } from "@clerin/shader-engine/language-service/format";
import type { LanguageService } from "@clerin/shader-engine/language-service/language-service";
import { message, type Message } from "@clerin/shader-engine/text/message";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { messageText } from "../messages";
import { GRAPH_SCHEME, type UnityRefusal } from "../protocol";
import { isRecord } from "./files";
import type { ProjectFiles } from "./project-files";
import { readShaderGraph, type GraphProperty } from "./shader-graph";
import type { UnityBridge } from "./unity-bridge";

/** The file id of the shader Unity makes of a graph. */
export const shaderOfGraph = (graph: string) => `${graph}.shader`;
/** The graph a shader is made of; null for a shader with a file. */
export const graphOfShader = (shader: string) => /\.shadergraph\.shader$/i.test(shader) ? shader.slice(0, -".shader".length) : null;
/** The asset of a shader, as Unity and its materials name it. */
export const assetOfShader = (shader: string) => graphOfShader(shader) ?? shader;

/** The path a document's URI stands for: a file's, or for the shader of a graph the graph's with `.shader` after it. */
export function documentPath(uri: string): string | null {
  if (uri.startsWith("file:")) return fileURLToPath(uri);
  return uri.startsWith(`${GRAPH_SCHEME}:`) ? fileURLToPath(`file:${uri.slice(GRAPH_SCHEME.length + 1)}`) : null;
}

/** As VS Code writes it, which takes another spelling for another document. */
export function graphUri(shaderPath: string): string {
  const path = shaderPath.replaceAll("\\", "/").replace(/^[A-Za-z]:/, (drive) => `/${drive.toLowerCase()}`);
  return `${GRAPH_SCHEME}:${path.split("/").map((name) => encodeURIComponent(name).replace(/[!'()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`)).join("/")}`;
}

type Tags = { name: string; value: string }[];
type GeneratedPass = { name: string; tags: Tags; source: string };
type Generated = { name: string; properties: (GraphProperty & { attributes: string[] })[]; subShaders: { tags: Tags; passes: GeneratedPass[] }[] };

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === "string") : []);
const records = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);
const word = (value: unknown) => typeof value === "string" ? value : "";
const tagsOf = (value: unknown): Tags => records(value).map(({ name, value: of }) => ({ name: word(name), value: word(of) }));

function generatedOf(content: Record<string, unknown>): Generated {
  return {
    name: word(content.name),
    properties: records(content.properties).map(({ name, label, type, value, attributes }) =>
      ({ name: word(name), label: word(label), type: word(type), value: word(value), attributes: strings(attributes) })),
    subShaders: records(content.subShaders).map(({ tags, passes }) => ({
      tags: tagsOf(tags), passes: records(passes).map(({ name, tags: own, source }) => ({ name: word(name), tags: tagsOf(own), source: word(source) })),
    })),
  };
}

// Unity's own lines are before it, which the analysis adds to every pass itself.
const START = "/* UNITY: Original start of shader */";
const quoted = (value: string) => `"${value.replace(/"/g, "'")}"`;
const block = (head: string, lines: string[]) => lines.length ? [head, "{", ...lines.map((line) => line && `    ${line}`), "}"] : [];
const tagLine = (tags: Tags) => tags.length ? [`Tags { ${tags.map(({ name, value }) => `${quoted(name)} = ${quoted(value)}`).join(" ")} }`] : [];

function shaderText(notes: string[], { name, properties, subShaders }: Generated, format = false): string {
  const passes = (list: GeneratedPass[]) => list.flatMap((pass) => {
    const code = (pass.source.split(START).at(-1) ?? "").replace(/\r\n?/g, "\n").trim();
    // Formatting keeps a directive that is written at the left edge there, but Unity writes all of the code so.
    const source = format ? code.replace(/^(?=.)/gm, " ".repeat(12)) : code;
    return ["Pass", "{", ...(pass.name ? [`    Name ${quoted(pass.name)}`] : []), ...tagLine(pass.tags).map((line) => `    ${line}`),
      "    HLSLPROGRAM", source, "    ENDHLSL", "}"];
  });
  return [
    ...notes.map((note) => `// ${note}`),
    `Shader ${quoted(name)}`, "{",
    ...block("Properties", properties.map(({ attributes, name: id, label, type, value }) =>
      `${attributes.map((attribute) => `[${attribute}] `).join("")}${id}(${quoted(label)}, ${type}) = ${value}`)).map((line) => `    ${line}`),
    ...subShaders.flatMap(({ tags, passes: list }) => ["SubShader", "{", ...tagLine(tags).map((line) => `    ${line}`), ...passes(list), "}"]),
    "}", "",
  ].join("\n");
}

/** `text`: the shader's as Unity gave it, null while it gave none. `imported`: what Unity had made of the graph when it was asked. `wanted`: it has to be asked for, once more when that was already done. */
type Entry = { text: string | null; refusal: UnityRefusal | null; imported: string | undefined; wanted: boolean; asking: Promise<void> | null };

type Input = {
  root: string;
  files: ProjectFiles;
  service: LanguageService;
  unity: Pick<UnityBridge, "ask" | "state" | "importedGraphs"> | undefined;
  /** Whether to format the code; else it keeps the columns Unity gave it. */
  format: boolean;
  /** The document of the graph's shader is another one now. */
  changed(graph: string): void;
};

export class GraphShaders {
  private readonly input: Input;
  private readonly entries = new Map<string, Entry>();
  private readonly closing = new AbortController();

  constructor(input: Input) {
    this.input = input;
  }

  /** The document of a graph's shader. It waits for the editor, unless none is connected. */
  async document(graph: string): Promise<string> {
    const known = this.entries.get(graph);
    await (known?.asking ?? (known && known.refusal === null ? null : this.ask(graph)));
    return this.entries.get(graph)?.text ?? this.outline(graph);
  }

  /** The shaders of these graphs that are there now. The others are asked for, and `changed` tells when they came. */
  ready(graphs: readonly string[]): string[] {
    return graphs.flatMap((graph) => {
      if (!this.entries.has(graph)) void this.ask(graph);
      return this.entries.get(graph)?.text ? [shaderOfGraph(graph)] : [];
    });
  }

  /** The shaders Unity has given, those of the graphs asked for last first. */
  given(): string[] {
    return [...this.entries].flatMap(([graph, { text }]) => text ? [shaderOfGraph(graph)] : []).reverse();
  }

  /** Graphs changed on disk, which Unity reads in its own time. What their files tell changes at once. */
  saved(): void {
    for (const [graph, { text }] of this.entries) if (text === null) this.input.changed(graph);
  }

  /** Unity read assets again: ask for the graphs in use that are others since. */
  imported(): void {
    const graphs = this.input.unity?.importedGraphs(this.input.root);
    if (graphs) for (const [graph, { imported }] of this.entries) if (graphs.get(graph) !== imported) void this.ask(graph);
  }

  /** The connection to the editor is another one: what it did not give before, it may give now. */
  connectionChanged(): void {
    for (const [graph, { refusal }] of this.entries) if (refusal !== null) void this.ask(graph);
  }

  dispose(): void {
    this.closing.abort();
  }

  private ask(graph: string): Promise<void> {
    const entry = this.entries.get(graph) ?? { text: null, refusal: null, imported: undefined, wanted: true, asking: null };
    this.entries.set(graph, entry);
    entry.wanted = true;
    entry.asking ??= this.answer(graph, entry).finally(() => {
      entry.asking = null;
    });
    return entry.asking;
  }

  private async answer(graph: string, entry: Entry): Promise<void> {
    const { unity, root, files, service, format } = this.input;
    const { signal } = this.closing;
    const before = { ...entry };
    while (entry.wanted) {
      entry.wanted = false;
      entry.imported = unity?.importedGraphs(root)?.get(graph);
      const answer = await unity?.ask(root, { operation: "source", asset: graph }, signal)
        .catch((error: unknown) => ({ content: null, error: String(error) }));
      if (signal.aborted) return;
      entry.refusal = answer ? answer.error : "closed";
      if (answer?.content) {
        const text = shaderText([messageText(message("graph.generated", { graph }))], generatedOf(answer.content), format);
        entry.text = format ? formattedText(new SourceFile(shaderOfGraph(graph), text)) : text;
      }
      // What Unity said before stays right while no editor runs.
      else if (entry.refusal === "missing") entry.text = null;
    }
    // The reason is only shown while there is no code, and nothing was before the first answer.
    if (entry.text === before.text && (entry.text !== null || before.refusal === null || entry.refusal === before.refusal)) return;
    const shader = shaderOfGraph(graph);
    if (entry.text === null) files.generated.delete(shader);
    else files.generated.set(shader, entry.text);
    service.hostFileChanged(shader);
    this.input.changed(graph);
  }

  private reason(refusal: UnityRefusal): Message {
    switch (refusal) {
      case "closed": return this.input.unity?.state(this.input.root) === "absent" ? message("graph.absent") : message("graph.closed");
      case "missing": return message("graph.missing");
      case "unknown": return message("graph.unknown");
      default: return message("graph.refused", { reason: refusal });
    }
  }

  /** What can be told without the editor, and why there is no code. */
  private outline(graph: string): string {
    const read = readShaderGraph(this.input.files.readSourceSync(graph) ?? "");
    const file = graph.slice(graph.lastIndexOf("/") + 1).replace(/\.shadergraph$/i, "");
    return shaderText([
      messageText(this.reason(this.entries.get(graph)?.refusal ?? "closed")),
      ...(read?.keywords.length ? [messageText(message("graph.keywords", { keywords: read.keywords.join(", ") }))] : []),
      ...(read?.functions.length ? [messageText(message("graph.functions", { functions: read.functions.map(({ name }) => name).join(", ") }))] : []),
    ], {
      name: read?.folder ? `${read.folder}/${file}` : file,
      properties: (read?.properties ?? []).map((property) => ({ ...property, attributes: [] })), subShaders: [],
    });
  }
}
