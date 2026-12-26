// What a Shader Graph file says of its shader. The file is JSON objects one
// after the other, the graph itself first, which name each other by ID. The
// code Unity generates from them is not in it.
import { isRecord } from "./files";
import { unityGuid } from "./unity-yaml";

/** A value a node passes to its function. `type`: as HLSL writes it, null for one that is not known. */
export type GraphArgument = { name: string; type: string | null };
/** A Custom Function node whose function is in an HLSL file. `precision`: null when Unity takes it from what is connected to the node. */
export type GraphFunction = { name: string; precision: "float" | "half" | null; source: string; inputs: GraphArgument[]; outputs: GraphArgument[] };
/** `value`: the default, in ShaderLab. */
export type GraphProperty = { name: string; label: string; type: string; value: string };
/** `subgraphs`, and the `source` of a function: the GUIDs of the files. */
export type ShaderGraph = { folder: string; properties: GraphProperty[]; keywords: string[]; subgraphs: string[]; functions: GraphFunction[] };

export const isShaderGraph = (uriOrPath: string) => /\.shadergraph$/i.test(uriOrPath);
export const isSubGraph = (uriOrPath: string) => /\.shadersubgraph$/i.test(uriOrPath);

type Json = Record<string, unknown>;

/** Null for a file that is no graph Unity saved. */
function graphObjects(text: string): Json[] | null {
  const objects: Json[] = [];
  // JSON has no line that starts with `}` before its end, as Unity indents it.
  for (const part of text.replace(/\r\n?/g, "\n").split(/(?<=^\})\n+(?=\{)/m)) {
    try {
      const object: unknown = JSON.parse(part);
      if (!isRecord(object)) return null;
      objects.push(object);
    } catch {
      return null;
    }
  }
  return typeof objects[0]?.m_Type === "string" && objects[0].m_Type.endsWith(".GraphData") ? objects : null;
}

const typeName = ({ m_Type }: Json) => typeof m_Type === "string" ? m_Type.slice(m_Type.lastIndexOf(".") + 1) : "";
const text = (value: unknown) => typeof value === "string" ? value : "";

const SLOT_TYPES: Record<string, string> = {
  Vector1: "float", Vector2: "float2", Vector3: "float3", Vector4: "float4", Boolean: "bool", ColorRGB: "float3", ColorRGBA: "float4",
  Matrix2: "float2x2", Matrix3: "float3x3", Matrix4: "float4x4", Gradient: "Gradient",
};
/** Objects that Shader Graph passes in a struct of its own, unless the slot is bare. */
const RESOURCES: Record<string, string> = {
  Texture2D: "Texture2D", Texture2DArray: "Texture2DArray", Texture3D: "Texture3D", Cubemap: "TextureCube", SamplerState: "SamplerState",
};
const STRUCTS: Record<string, string> = { TextureCube: "UnityTextureCube" };

function argument(slot: Json): GraphArgument {
  const kind = typeName(slot).replace(/(?:Input)?MaterialSlot$/, "");
  const resource = RESOURCES[kind];
  const type = SLOT_TYPES[kind] ?? (resource ? (slot.m_BareResource === true ? resource : STRUCTS[resource] ?? `Unity${resource}`) : null);
  return { name: text(slot.m_ShaderOutputName), type };
}

const number = (value: unknown) => typeof value === "number" ? value : 0;
const color = (value: unknown, fields: string) => `(${[...fields].map((field) => number(isRecord(value) ? value[field] : 0)).join(", ")})`;

function property(object: Json): GraphProperty | null {
  const name = text(object.m_OverrideReferenceName) || text(object.m_DefaultReferenceName);
  // Unity gives one that is not exposed no line in Properties.
  if (!name || object.m_GeneratePropertyBlock === false) return null;
  const { m_Value: value } = object;
  const shown = (type: string, of: string): GraphProperty => ({ name, label: text(object.m_Name), type, value: of });
  switch (typeName(object).replace(/ShaderProperty$/, "")) {
    case "Vector1": {
      const range = isRecord(object.m_RangeValues) ? object.m_RangeValues : {};
      return shown(object.m_FloatType === 1 ? `Range(${number(range.x)}, ${number(range.y)})` : "Float", String(number(value)));
    }
    case "Boolean": return shown("Float", value === true ? "1" : "0");
    case "Vector2": case "Vector3": case "Vector4": return shown("Vector", color(value, "xyzw"));
    case "Color": return shown("Color", color(value, "rgba"));
    case "Texture2D": return shown("2D", '"white" {}');
    case "Texture2DArray": return shown("2DArray", '"" {}');
    case "Texture3D": return shown("3D", '"white" {}');
    case "Cubemap": return shown("Cube", '"" {}');
    default: return null;
  }
}

// ShaderKeyword's KeywordType and the name each entry of an enum adds to it.
const ENUM_KEYWORD = 1;
function keywordNames(object: Json): string[] {
  const name = text(object.m_OverrideReferenceName) || text(object.m_DefaultReferenceName);
  if (!name) return [];
  if (object.m_KeywordType !== ENUM_KEYWORD) return [name];
  return (Array.isArray(object.m_Entries) ? object.m_Entries : []).flatMap((entry) => isRecord(entry) ? [`${name}_${text(entry.referenceName)}`] : []);
}

// Shader Graph's Precision of a node and GraphPrecision of a graph.
const NODE_PRECISION = { single: 1, half: 2, graph: 3 };
const GRAPH_PRECISION = { single: 0, half: 2 };
function precisionOf(node: unknown, graph: unknown): GraphFunction["precision"] {
  const ofGraph = node === NODE_PRECISION.graph;
  if (node === NODE_PRECISION.single || (ofGraph && graph === GRAPH_PRECISION.single)) return "float";
  return node === NODE_PRECISION.half || (ofGraph && graph === GRAPH_PRECISION.half) ? "half" : null;
}

const FROM_FILE = 0;
const OUTPUT = 1;

export function readShaderGraph(source: string): ShaderGraph | null {
  const objects = graphObjects(source);
  if (!objects) return null;
  const [graph] = objects;
  const byId = new Map(objects.map((object) => [object.m_ObjectId, object]));
  const listed = (list: unknown): Json[] => (Array.isArray(list) ? list : []).flatMap((entry): Json[] => {
    const object = isRecord(entry) ? byId.get(entry.m_Id) : undefined;
    return object ? [object] : [];
  });
  const subgraphs = new Set<string>();
  const functions: GraphFunction[] = [];
  for (const node of listed(graph.m_Nodes)) {
    const kind = typeName(node);
    if (kind === "SubGraphNode") {
      const guid = unityGuid(/"guid":\s*"(\w+)"/.exec(text(node.m_SerializedSubGraph))?.[1]);
      if (guid) subgraphs.add(guid);
    } else if (kind === "CustomFunctionNode" && node.m_SourceType === FROM_FILE) {
      const guid = unityGuid(node.m_FunctionSource);
      const slots = listed(node.m_Slots);
      if (!guid || !text(node.m_FunctionName)) continue;
      functions.push({
        name: text(node.m_FunctionName), precision: precisionOf(node.m_Precision, graph.m_GraphPrecision), source: guid,
        inputs: slots.filter(({ m_SlotType }) => m_SlotType !== OUTPUT).map(argument),
        outputs: slots.filter(({ m_SlotType }) => m_SlotType === OUTPUT).map(argument),
      });
    }
  }
  return {
    folder: text(graph.m_Path),
    properties: listed(graph.m_Properties).flatMap((object) => property(object) ?? []),
    keywords: listed(graph.m_Keywords).flatMap(keywordNames),
    subgraphs: [...subgraphs], functions,
  };
}
