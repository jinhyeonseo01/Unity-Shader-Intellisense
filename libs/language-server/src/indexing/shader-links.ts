import type { FileLocation } from "@clerin/shader-engine/language-service/language-service";
import { isShaderFile, parseShaderLab, type ShaderLabString } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { scanShaderFind, type ShaderFindScan } from "./csharp-shader-find";

type Kind = "shader" | "pass" | "fallback" | "dependency" | "useShader" | "usePass" | "find" | "badUsePass";
export type NameSite = FileLocation & { kind: Kind; shader: string; pass?: string; subShader?: number };
type ShaderFile = {
  sites: NameSite[];
  indirect: { shader: string; pass?: string }[];
  generatedPasses: boolean;
  complete: boolean;
};

export type ShaderLinks = {
  shaders: ReadonlyMap<string, ShaderFile>;
  scripts: ReadonlyMap<string, ShaderFindScan>;
  declarations: ReadonlyMap<string, NameSite[]>;
  references: ReadonlyMap<string, NameSite[]>;
  sites: ReadonlyMap<string, NameSite[]>;
  renameBlockedShaders: ReadonlySet<string>;
  complete: boolean;
};

export const nameKey = ({ shader, pass }: Pick<NameSite, "shader" | "pass">) =>
  JSON.stringify([shader, pass?.toUpperCase() ?? null]);

export const isDeclaration = (site: NameSite) => site.kind === "shader" || site.kind === "pass";

function append<K, T>(map: Map<K, T[]>, key: K, item: T): void {
  const found = map.get(key);
  if (found) found.push(item);
  else map.set(key, [item]);
}

function plain(token: ShaderLabString | null): token is ShaderLabString {
  return !!token?.closed && !/["\\\x00-\x1f]/.test(token.value);
}

function location(file: SourceFile, start: number, end: number): FileLocation {
  return { fileId: file.fileId, ...file.positionOf(start), length: end - start };
}

function findBindings(scripts: Iterable<ShaderFindScan>) {
  let declaresUnityShader = false;
  let shadowsImport = false;
  for (const row of scripts) {
    declaresUnityShader ||= row.declaresUnityShader;
    shadowsImport ||= row.declaresShader || row.globalAlias;
  }
  return { declaresUnityShader, shadowsImport };
}

function findSites(file: SourceFile, scan: ShaderFindScan, { declaresUnityShader, shadowsImport }: ReturnType<typeof findBindings>) {
  return scan.calls.map((call) => ({
    site: { ...location(file, call.start, call.end), kind: "find", shader: call.name } satisfies NameSite,
    uncertain: declaresUnityShader || (call.receiver === "import" && shadowsImport),
    receiver: call.receiver,
  }));
}

function shaderFile(file: SourceFile): ShaderFile {
  const doc = parseShaderLab(file);
  const sites: NameSite[] = [];
  const indirect: ShaderFile["indirect"] = [];
  let complete = doc.shaderCount === 1 && plain(doc.nameToken) && !!doc.nameToken.value;
  const add = (token: ShaderLabString, kind: Kind, shader: string, offset = 0, length = token.value.length,
    pass?: string, subShader?: number) => {
    const start = token.start + 1 + offset;
    sites.push({ ...location(file, start, start + length), kind, shader, pass, subShader });
  };
  if (complete && doc.nameToken) add(doc.nameToken, "shader", doc.nameToken.value);
  for (const sub of doc.subShaders) {
    for (const { nameToken, usePassToken } of sub.passes) {
      if (plain(nameToken) && doc.name && nameToken.value) add(nameToken, "pass", doc.name, 0, nameToken.value.length, nameToken.value, sub.index);
      else if (nameToken) complete = false;
      if (plain(usePassToken)) {
        const slash = usePassToken.value.lastIndexOf("/");
        if (slash <= 0 || slash === usePassToken.value.length - 1) {
          add(usePassToken, "badUsePass", usePassToken.value);
          continue;
        }
        const shader = usePassToken.value.slice(0, slash);
        const pass = usePassToken.value.slice(slash + 1);
        indirect.push({ shader, pass });
        add(usePassToken, "useShader", shader, 0, slash);
        add(usePassToken, "usePass", shader, slash + 1, pass.length, pass);
      } else if (usePassToken) complete = false;
    }
  }
  for (const { nameToken } of doc.fallbacks) {
    if (plain(nameToken) && nameToken.value) {
      indirect.push({ shader: nameToken.value });
      add(nameToken, "fallback", nameToken.value);
    } else if (nameToken) complete = false;
  }
  for (const { shaderToken } of doc.dependencies) {
    if (plain(shaderToken) && shaderToken.value) add(shaderToken, "dependency", shaderToken.value);
    else complete = false;
  }
  const generatedPasses = doc.programBlocks.some((block) => block.kind === "program" &&
    /^[ \t]*#[ \t]*pragma[ \t]+surface\b/m.test(file.text.slice(block.start, block.end)));
  return { sites: doc.shaderCount === 1 ? sites : [], indirect, generatedPasses, complete };
}

export function indexShaderLinks(inventory: ReadonlyMap<string, string | null>, assets: ReadonlyMap<string, string | null>,
  previous: { names: ShaderLinks; inventory: ReadonlyMap<string, string | null>; assets: ReadonlyMap<string, string | null> } | null,
  sources: ReadonlyMap<string, SourceFile>, current: () => boolean,
): ShaderLinks | null {
  const shaders = new Map<string, ShaderFile>();
  const scripts = new Map<string, ShaderFindScan>();
  const declarations = new Map<string, NameSite[]>();
  const references = new Map<string, NameSite[]>();
  const sites = new Map<string, NameSite[]>();
  const renameBlockedShaders = new Set<string>();
  let complete = true;
  const remember = (site: NameSite) => {
    append(sites, site.fileId, site);
    if (site.kind !== "badUsePass") append(isDeclaration(site) ? declarations : references, nameKey(site), site);
  };
  for (const [id, text] of inventory) {
    if (!current()) return null;
    if (!isShaderFile(id)) continue;
    if (text === null) {
      complete = false;
      continue;
    }
    const old = previous?.inventory.get(id) === text ? previous.names.shaders.get(id) : undefined;
    const file = sources.get(id);
    if (!file) return null;
    const row = old ?? shaderFile(file);
    shaders.set(id, row);
    if (!row.complete) complete = false;
    for (const site of row.sites) remember(site);
  }
  for (const [id, text] of assets) {
    if (!current()) return null;
    if (!/\.cs$/i.test(id)) continue;
    if (text === null) {
      complete = false;
      continue;
    }
    // Most scripts have no receiver or declaration to check.
    if (!/\bShader\b/.test(text)) continue;
    const old = previous?.assets.get(id) === text ? previous.names.scripts.get(id) : undefined;
    scripts.set(id, old ?? scanShaderFind(text));
  }
  const bindings = findBindings(scripts.values());
  for (const [id, scan] of scripts) {
    if (!current()) return null;
    const text = assets.get(id);
    if (!scan.calls.length || text == null) continue;
    for (const { site, uncertain, receiver } of findSites(new SourceFile(id, text), scan, bindings)) {
      // C# can bind a non-global receiver in another source file or assembly.
      if (uncertain || receiver !== "global") renameBlockedShaders.add(site.shader);
      if (!uncertain) remember(site);
    }
  }
  return { shaders, scripts, declarations, references, sites, renameBlockedShaders, complete };
}

export function nameAt(index: ShaderLinks, fileId: string, line: number, col: number): NameSite | undefined {
  return siteAt(index.sites.get(fileId) ?? [], line, col);
}

function siteAt(sites: readonly NameSite[], line: number, col: number): NameSite | undefined {
  return sites.find((site) => site.line === line && site.col <= col &&
    (site.kind === "find" ? col <= site.col + site.length : col < site.col + site.length));
}

export function findSiteAt(index: ShaderLinks, fileId: string, text: string, line: number, col: number): NameSite | undefined {
  if (!/\bShader\b/.test(text)) return undefined;
  const file = new SourceFile(fileId, text);
  const scan = scanShaderFind(file.text);
  if (!scan.calls.length) return undefined;
  const otherScripts = [...index.scripts].filter(([id]) => id !== fileId).map(([, row]) => row);
  const sites = findSites(file, scan, findBindings([...otherScripts, scan])).flatMap(({ site, uncertain }) => uncertain ? [] : [site]);
  return siteAt(sites, line, col);
}

/** The string at the position that names a shader, or with `pass` the pass of one, as ShaderLab writes it. It can be empty. `typed`: its text before the position. */
export function commandNameAt(fileId: string, text: string, line: number, col: number): { site: NameSite; typed: string; pass: boolean } | undefined {
  const file = new SourceFile(fileId, text);
  const doc = parseShaderLab(file);
  const offset = file.offsetOf({ line, col });
  const find = (tokens: (ShaderLabString | null)[]) => tokens.find((token) => plain(token) && token.start < offset && offset < token.end);
  const used = find(doc.subShaders.flatMap(({ passes }) => passes.map(({ usePassToken }) => usePassToken)));
  const token = used ?? find([...doc.fallbacks.map(({ nameToken }) => nameToken), ...doc.dependencies.map(({ shaderToken }) => shaderToken)]);
  return token ? { site: { ...location(file, token.start + 1, token.end - 1), kind: used ? "badUsePass" : "fallback", shader: token.value },
    typed: file.text.slice(token.start + 1, offset), pass: !!used } : undefined;
}

export function nameDefinitions(index: ShaderLinks, site: NameSite): NameSite[] {
  if (site.kind === "badUsePass") return [];
  const shaders = index.declarations.get(nameKey({ shader: site.shader })) ?? [];
  if (shaders.length !== 1) return [];
  const rows = index.declarations.get(nameKey(site)) ?? [];
  if (isDeclaration(site)) return [site];
  // In each eligible SubShader, Unity uses the last Pass with this name.
  // Hardware and render pipeline support can change which SubShader is used.
  return site.pass === undefined ? rows : [...new Map(rows.map((row) => [row.subShader, row])).values()];
}

export function canResolveIndirectPass(index: ShaderLinks, shader: string, pass: string, target?: string): boolean {
  const pending = [shader];
  const seen = new Set<string>();
  while (pending.length) {
    const name = pending.pop()!;
    if (seen.has(name)) continue;
    if (name === target) return true;
    if (name !== shader && target === undefined && index.declarations.has(nameKey({ shader: name, pass }))) return true;
    seen.add(name);
    const declarations = index.declarations.get(nameKey({ shader: name }));
    if (!declarations?.length && target === undefined) return true;
    for (const declaration of declarations ?? []) {
      const row = index.shaders.get(declaration.fileId);
      if (target === undefined && row?.generatedPasses) return true;
      for (const next of row?.indirect ?? []) {
        if (next.pass === undefined || next.pass.toUpperCase() === pass.toUpperCase()) pending.push(next.shader);
      }
    }
  }
  return false;
}
