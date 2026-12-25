// The shader and pass a project's file is analyzed in. Unity compiles no
// header by itself: it is read as a part of a program that includes it.
import type { LanguageService, QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { BUILTIN_INCLUDE_ROOT } from "@clerin/shader-engine/preprocess/include-resolver";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isWholeFileProgram, type AnalysisHost } from "@clerin/shader-engine/unit/package-units";
import type { IndexedHost } from "../indexing/project-index";
import type { HostChoices, HostPass, HostSource, ShaderPass } from "../protocol";
import { graphOfShader, type GraphShaders } from "./graph-shaders";
import type { EnteredPass, PreviewStore } from "./preview-store";
import { isShaderHeader } from "./project-files";
import type { ProjectIndexing } from "./project-indexing";
import type { ShaderProfiles } from "./shader-profiles";

/** Whether Unity compiles the file itself, so that a header can be analyzed in it. */
export const isProgram = (fileId: string) => isShaderFile(fileId) || isWholeFileProgram(fileId);
/** Whether a file can be analyzed in a program that includes it. */
export const canUseHost = (fileId: string) => !/\.(?:shader|urtshader|raytrace)$/i.test(fileId);
/** Whether a file can be analyzed as if a pass that does not include it did. The preview holds no built-in file. */
const canAssumeHost = (fileId: string) => isShaderHeader(fileId) && !fileId.startsWith(`${BUILTIN_INCLUDE_ROOT}/`);
export const sameHost = (a: IndexedHost, b: IndexedHost | null | undefined) =>
  a.shader === b?.shader && a.pass?.subShader === b.pass?.subShader && a.pass?.pass === b.pass?.pass;

// Each has to be preprocessed under the previewed environment to know.
const MAX_POSSIBLE_HOSTS = 32;
// Unity has to be asked for the code of each.
const MAX_GRAPHS = 4;
// Each has many passes to preprocess.
const MAX_GIVEN_GRAPHS = 4;

type HostInput = {
  root: string;
  service: LanguageService;
  profiles: ShaderProfiles;
  index: Pick<ProjectIndexing<unknown>, "hosts" | "confirmedHost">;
  preview: PreviewStore;
  graphs: Pick<GraphShaders, "ready" | "given">;
  /** The open programs, which can host a header while the index is unavailable. */
  open: ReadonlySet<string>;
};

export class ShaderHosts {
  private readonly input: HostInput;

  constructor(input: HostInput) {
    this.input = input;
  }

  /**
   * A .shader's own pass when the user chose one. For a header the pass the
   * user chose, while it includes the header or is assumed to, else the one the header was
   * entered from, else one the last snapshot found (also while a change is
   * being indexed), else one of the programs that are open, previewed, or
   * under a previewed environment, else one of a Shader Graph.
   */
  async hostOf(fileId: string, current: () => boolean): Promise<{ host: AnalysisHost | null; source: HostSource }> {
    const { service, index, open } = this.input;
    const wanted = this.chosenHost(fileId);
    const graph = wanted && graphOfShader(wanted.shader);
    if (graph) this.input.graphs.ready([graph]);
    const chosen = wanted ? await this.passNow(wanted) : null;
    if (!canUseHost(fileId)) return chosen?.shader === fileId ? { host: chosen, source: "chosen" } : { host: null, source: "auto" };
    const confirm = (candidates: IndexedHost[]) => service.confirmHost(fileId, candidates, this.keywordsOf, current);
    const kept = chosen && await confirm([chosen]);
    if (kept) return { host: kept, source: "chosen" };
    if (chosen && wanted?.assumed && canAssumeHost(fileId)) return { host: { ...chosen, assumed: true }, source: "assumed" };
    const source = wanted ? "chosen-unavailable" : "auto";
    const entered = current() ? await this.enteredHost(fileId, current) : null;
    if (entered) return { host: entered, source: wanted ? source : "entered" };
    if (!current()) return { host: null, source };
    const indexed = isShaderHeader(fileId) ? await index.confirmedHost(fileId, confirm, current) : undefined;
    if (indexed || !current()) return { host: indexed ?? null, source };
    const others = new Set([...await this.previewedShaders(fileId), ...(indexed === undefined ? open : [])]);
    const found = await service.autoHost(fileId, [...others], this.keywordsOf, current);
    if (found || !current()) return { host: found, source };
    return { host: await service.autoHost(fileId, await this.graphShaders(fileId), this.keywordsOf, current), source };
  }

  /** The passes a header can be analyzed in, or a .shader's own, and the one in use. */
  async choices(fileId: string, profile: QueryProfile, source: HostSource, current: () => boolean): Promise<Omit<HostChoices, "revision"> | null> {
    const { service, profiles, index, open } = this.input;
    const { host } = profile;
    const choices: HostChoices["choices"] = [];
    if (isShaderFile(fileId)) {
      for (const { subShader, pass, passName, label } of await service.programPasses(fileId)) {
        choices.push({ shader: fileId, subShader, pass, name: passName, label, line: null });
      }
      const active = host?.pass ?? (await service.analysisHost(fileId, profile) || null)?.active;
      const at = choices.findIndex(({ subShader, pass }) => subShader === active?.subShader && pass === active?.pass);
      return { choices, active: at < 0 ? null : at, auto: source !== "chosen", assumable: false };
    }
    if (!canUseHost(fileId)) return { choices, active: null, auto: true, assumable: false };
    const indexed = isShaderHeader(fileId) ? await index.hosts(fileId) : null;
    // The index's order first: the shaders of its first candidates.
    const candidates = new Set([...(host ? [host.shader] : []), ...(indexed?.candidates ?? []).map(({ shader }) => shader),
      ...open, ...await this.previewedShaders(fileId), ...await this.graphShaders(fileId)]);
    for (const shader of candidates) {
      for (const { subShader, pass, passName, label, line } of await service.hostPasses(fileId, shader, profiles.keywords(shader), current)) {
        choices.push({ shader, subShader, pass, name: passName, label, line: line === null ? null : line - 1 });
      }
      if (!current()) return null;
    }
    const active = choices.findIndex(({ shader, subShader, pass }) => sameHost({ shader, pass: { subShader, pass } }, host));
    return { choices, active: active < 0 ? null : active, auto: source !== "chosen" && source !== "assumed", assumable: canAssumeHost(fileId) };
  }

  /** The passes of a .shader a header can be assumed to be in. */
  async shaderPasses(shader: string): Promise<ShaderPass[]> {
    return (await this.input.service.programPasses(shader)).map(({ subShader, pass, passName, label }) => ({ shader, subShader, pass, name: passName, label }));
  }

  /**
   * The passes with the file whose own lines define one of the names, by name.
   * Only the shaders whose text defines one are preprocessed.
   */
  async definingPasses(fileId: string, names: readonly string[], current: () => boolean): Promise<Map<string, ShaderPass[]>> {
    const { service, profiles, index } = this.input;
    const found = new Map<string, ShaderPass[]>();
    const indexed = isShaderHeader(fileId) && names.length ? await index.hosts(fileId) : null;
    const shaders = isShaderFile(fileId) ? [fileId]
      : !names.length || !canUseHost(fileId) ? [] : new Set([...(indexed?.candidates ?? []).map(({ shader }) => shader), ...this.input.open, ...await this.previewedShaders(fileId),
        ...await this.graphShaders(fileId)]);
    for (const shader of shaders) {
      if (!isShaderFile(shader)) continue;
      const defining = (await service.passDefines(shader)).map(({ pass, names: defined }) => ({ pass, names: names.filter((name) => defined.includes(name)) }))
        .filter((entry) => entry.names.length);
      if (!defining.length) continue;
      const passes = shader === fileId ? await service.programPasses(shader) : await service.hostPasses(fileId, shader, profiles.keywords(shader), current);
      if (!current()) return found;
      for (const { subShader, pass, passName, label } of passes) {
        const own = defining.find((entry) => entry.pass.subShader === subShader && entry.pass.pass === pass);
        for (const name of own?.names ?? []) found.set(name, [...found.get(name) ?? [], { shader, subShader, pass, name: passName, label }]);
      }
    }
    return found;
  }

  /** The shader and pass a line of a file is shown in, for a header that is entered from there. */
  async passShown(fileId: string, line: number, profile: QueryProfile): Promise<EnteredPass | null> {
    const { service } = this.input;
    const host = isShaderFile(fileId) ? { shader: fileId, pass: await service.passAt(fileId, line + 1, profile) }
      : isWholeFileProgram(fileId) ? { shader: fileId, pass: null } : profile.host;
    if (!host?.pass) return host && { shader: host.shader, pass: null, name: null };
    const { shader, pass: { subShader, pass } } = host;
    const name = (await service.programPasses(shader)).find((choice) => choice.subShader === subShader && choice.pass === pass)?.passName ?? null;
    return { shader, pass: { subShader, pass }, name };
  }

  private readonly keywordsOf = (shader: string) => this.input.profiles.keywords(shader);

  private chosenHost(fileId: string): HostPass | undefined {
    return this.input.preview.project(this.input.root).hosts[fileId];
  }

  /** The shaders whose preview can turn on an include of the header that the index did not follow. */
  private async previewedShaders(fileId: string): Promise<string[]> {
    const { root, preview, index, open } = this.input;
    const { environment, shaders } = preview.project(root);
    if (!environment) return Object.keys(shaders);
    const indexed = isShaderHeader(fileId) ? await index.hosts(fileId) : null;
    return [...Object.keys(shaders), ...open, ...(indexed?.possible.slice(0, MAX_POSSIBLE_HOSTS) ?? [])];
  }

  /**
   * The shaders of Shader Graphs that can include the header, of those the Unity editor has given: first the graphs
   * whose nodes call it. No index knows what else the code of a graph includes, so any other can.
   */
  private async graphShaders(fileId: string): Promise<string[]> {
    if (!isShaderHeader(fileId)) return [];
    const { index, graphs } = this.input;
    const calling = graphs.ready((await index.hosts(fileId))?.graphs.slice(0, MAX_GRAPHS) ?? []);
    return [...new Set([...calling, ...graphs.given().slice(0, MAX_GIVEN_GRAPHS)])];
  }

  /** The pass the header was entered from, else another pass of that shader; null when none includes it. */
  private async enteredHost(fileId: string, current: () => boolean): Promise<IndexedHost | null> {
    const { root, service, preview } = this.input;
    const entered = preview.enteredPass(root, fileId);
    if (!entered) return null;
    const { shader, pass, name } = entered;
    const same = pass && await this.passNow({ shader, ...pass, name });
    return (same && await service.confirmHost(fileId, [same], this.keywordsOf, current))
      ?? (current() ? service.autoHost(fileId, [shader], this.keywordsOf, current) : null);
  }

  /** A pass the user picked or came from, found by its name when an edit moved it. */
  async passNow({ shader, subShader, pass, name }: HostPass): Promise<IndexedHost | null> {
    const named = (await this.input.service.programPasses(shader)).filter(({ passName }) => passName === name);
    const found = named.find((choice) => choice.subShader === subShader && choice.pass === pass)
      ?? (name !== null && named.length === 1 ? named[0] : undefined);
    return found ? { shader, pass: { subShader: found.subShader, pass: found.pass } } : null;
  }
}
