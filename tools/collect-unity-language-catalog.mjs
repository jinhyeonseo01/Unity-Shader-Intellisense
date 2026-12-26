import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

function toPosix(value) {
  return String(value || "").replace(/\\/g, "/");
}

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

function parseCliArgs(argv) {
  const result = {
    unityProjectRoot: ".",
    versionDir: "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];
    const consumeNext = () => {
      i += 1;
      return next;
    };
    if (token === "--unity-project-root" || token === "-UnityProjectRoot") {
      result.unityProjectRoot = consumeNext() || ".";
      continue;
    }
    if (token === "--version-dir") {
      result.versionDir = consumeNext() || "";
    }
  }
  return result;
}

function pushUnique(list, value) {
  const normalized = String(value || "").trim();
  if (!normalized) return;
  if (!list.includes(normalized)) {
    list.push(normalized);
  }
}

function createNumericTypeVariants(base) {
  const variants = [base];
  for (let n = 2; n <= 4; n += 1) {
    variants.push(`${base}${n}`);
  }
  for (let rows = 2; rows <= 4; rows += 1) {
    for (let cols = 2; cols <= 4; cols += 1) {
      variants.push(`${base}${rows}x${cols}`);
    }
  }
  return variants;
}

const DEFAULT_HLSL_CORE = [
  "if",
  "else",
  "for",
  "while",
  "do",
  "switch",
  "case",
  "default",
  "break",
  "continue",
  "return",
  "discard",
];

const DEFAULT_HLSL_QUALIFIERS = [
  "in",
  "out",
  "inout",
  "uniform",
  "const",
  "static",
  "inline",
  "extern",
  "volatile",
  "groupshared",
  "shared",
  "register",
  "packoffset",
  "row_major",
  "column_major",
  "precise",
];

const DEFAULT_HLSL_TYPES = [
  "void",
  ...createNumericTypeVariants("bool"),
  ...createNumericTypeVariants("int"),
  ...createNumericTypeVariants("uint"),
  ...createNumericTypeVariants("half"),
  ...createNumericTypeVariants("float"),
  ...createNumericTypeVariants("double"),
  ...createNumericTypeVariants("real"),
  ...createNumericTypeVariants("min16float"),
  ...createNumericTypeVariants("min16int"),
  ...createNumericTypeVariants("min16uint"),
  ...createNumericTypeVariants("min10float"),
  ...createNumericTypeVariants("snorm"),
  ...createNumericTypeVariants("unorm"),
  "float16_t",
  "int16_t",
  "uint16_t",
  "int64_t",
  "uint64_t",
  "dword",
  "sampler",
  "sampler1D",
  "sampler2D",
  "sampler3D",
  "samplerCUBE",
  "Texture1D",
  "Texture1DArray",
  "Texture2D",
  "Texture2DArray",
  "Texture2DMS",
  "Texture2DMSArray",
  "Texture3D",
  "TextureCube",
  "TextureCubeArray",
  "RWTexture1D",
  "RWTexture1DArray",
  "RWTexture2D",
  "RWTexture2DArray",
  "RWTexture3D",
  "RasterizerOrderedTexture1D",
  "RasterizerOrderedTexture1DArray",
  "RasterizerOrderedTexture2D",
  "RasterizerOrderedTexture2DArray",
  "RasterizerOrderedTexture3D",
  "StructuredBuffer",
  "RWStructuredBuffer",
  "AppendStructuredBuffer",
  "ConsumeStructuredBuffer",
  "Buffer",
  "RWBuffer",
  "ByteAddressBuffer",
  "RWByteAddressBuffer",
  "RasterizerOrderedBuffer",
  "RasterizerOrderedByteAddressBuffer",
  "RasterizerOrderedStructuredBuffer",
  "InputPatch",
  "OutputPatch",
  "PointStream",
  "LineStream",
  "TriangleStream",
  "SamplerState",
  "SamplerComparisonState",
  "cbuffer",
  "struct",
  "typedef",
  "namespace",
];

const DEFAULT_HLSL_INTERPOLATION = ["centroid", "linear", "noperspective", "nointerpolation", "sample"];
const DEFAULT_HLSL_ATTRIBUTES = [
  "branch",
  "call",
  "flatten",
  "loop",
  "unroll",
  "fastopt",
  "allow_uav_condition",
  "clipplanes",
  "numthreads",
  "earlydepthstencil",
  "domain",
  "outputcontrolpoints",
  "outputtopology",
  "partitioning",
  "patchconstantfunc",
  "maxtessfactor",
  "maxvertexcount",
  "instance",
];

const DEFAULT_SHADERLAB_COMMANDS = [
  "Shader",
  "Properties",
  "Category",
  "SubShader",
  "Pass",
  "UsePass",
  "GrabPass",
  "Tags",
  "PackageRequirements",
  "LOD",
  "Cull",
  "ZClip",
  "Blend",
  "BlendOp",
  "AlphaToMask",
  "Conservative",
  "ColorMask",
  "ZTest",
  "ZWrite",
  "Offset",
  "Stencil",
  "HLSLINCLUDE",
  "HLSLPROGRAM",
  "ENDHLSL",
  "CGINCLUDE",
  "CGPROGRAM",
  "ENDCG",
  "Fallback",
  "FallBack",
  "CustomEditor",
  "Name",
];

const DEFAULT_PROPERTY_ATTRIBUTES = [
  "HideInInspector",
  "NoScaleOffset",
  "Normal",
  "Gamma",
  "HDR",
  "NonModifiableTextureData",
  "MainTexture",
  "MainColor",
  "PerRendererData",
  "Toggle",
  "ToggleUI",
  "ToggleOff",
  "KeywordEnum",
  "Enum",
  "PowerSlider",
  "IntRange",
  "Header",
  "Space",
  "MaterialToggle",
  "MaterialEnum",
];

const DEFAULT_PRAGMA_DIRECTIVES = [
  "target",
  "require",
  "vertex",
  "fragment",
  "geometry",
  "hull",
  "domain",
  "kernel",
  "surface",
  "debug",
  "multi_compile",
  "multi_compile_fwdbase",
  "multi_compile_fwdbasealpha",
  "multi_compile_fwdadd",
  "multi_compile_fwdadd_fullshadows",
  "multi_compile_fog",
  "multi_compile_instancing",
  "multi_compile_lightpass",
  "multi_compile_particles",
  "multi_compile_prepassfinal",
  "multi_compile_shadowcaster",
  "multi_compile_shadowcollector",
  "multi_compile_fragment",
  "multi_compile_vertex",
  "multi_compile_local",
  "multi_compile_local_fragment",
  "multi_compile_local_vertex",
  "shader_feature",
  "shader_feature_local",
  "shader_feature_local_fragment",
  "shader_feature_local_vertex",
  "dynamic_branch",
  "dynamic_branch_local",
  "dynamic_branch_local_fragment",
  "dynamic_branch_local_vertex",
  "skip_variants",
  "hardware_tier_variants",
  "only_renderers",
  "exclude_renderers",
  "instancing_options",
  "editor_sync_compilation",
  "once",
  "enable_d3d11_debug_symbols",
  "pssl_target_output_format",
  "skip_optimizations",
  "hlslcc_bytecode_disassembly",
  "disable_fastmath",
  "enable_cbuffer",
  "warning",
  "never_use_dxc",
  "use_dxc",
  "enable_debug_symbols",
];

const DEFAULT_SEMANTICS = [
  "SV_Position",
  "SV_POSITION",
  "SV_Target",
  "SV_TARGET",
  "SV_Target0",
  "SV_TARGET0",
  "SV_Target1",
  "SV_TARGET1",
  "SV_Target2",
  "SV_TARGET2",
  "SV_Target3",
  "SV_TARGET3",
  "SV_Depth",
  "SV_DEPTH",
  "SV_VertexID",
  "SV_VERTEXID",
  "SV_InstanceID",
  "SV_INSTANCEID",
  "SV_IsFrontFace",
  "SV_ISFRONTFACE",
  "SV_PrimitiveID",
  "SV_PRIMITIVEID",
  "SV_ClipDistance",
  "SV_CLIPDISTANCE",
  "SV_CullDistance",
  "SV_CULLDISTANCE",
  "SV_Coverage",
  "SV_COVERAGE",
  "SV_InnerCoverage",
  "SV_INNERCOVERAGE",
  "SV_OutputControlPointID",
  "SV_OUTPUTCONTROLPOINTID",
  "SV_InsideTessFactor",
  "SV_INSIDETESSFACTOR",
  "SV_DispatchThreadID",
  "SV_GroupID",
  "SV_GroupThreadID",
  "SV_GroupIndex",
  "SV_SampleIndex",
  "SV_RenderTargetArrayIndex",
  "TEXCOORD0",
  "TEXCOORD1",
  "TEXCOORD2",
  "TEXCOORD3",
  "COLOR",
  "POSITION",
  "NORMAL",
  "TANGENT",
  "BINORMAL",
  "BLENDINDICES",
  "BLENDWEIGHT",
  "VFACE",
  "VPOS",
  "DEPTH",
  "SAMPLE",
  "FOG",
  "PSIZE",
];

const KNOWN_HLSL_ATTRIBUTE_SET = new Set(DEFAULT_HLSL_ATTRIBUTES.map((item) => item.toLowerCase()));
const KNOWN_PROPERTY_ATTRIBUTE_SET = new Set(DEFAULT_PROPERTY_ATTRIBUTES.map((item) => item.toLowerCase()));
const PROPERTY_ATTRIBUTE_CANONICAL = new Map(DEFAULT_PROPERTY_ATTRIBUTES.map((item) => [item.toLowerCase(), item]));

function stripLineComment(line) {
  const idx = String(line || "").indexOf("//");
  return idx >= 0 ? line.slice(0, idx) : line;
}

function countChar(text, ch) {
  let n = 0;
  for (const item of text) {
    if (item === ch) n += 1;
  }
  return n;
}

function parseLeadingAttributes(line) {
  const attrs = [];
  let rest = String(line || "").trimStart();
  while (rest.startsWith("[")) {
    const match = /^\[\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^\\\]]*\))?\s*\]\s*/.exec(rest);
    if (!match) break;
    attrs.push(match[1]);
    rest = rest.slice(match[0].length);
  }
  return attrs;
}

function canonicalPropertyAttribute(name) {
  const lowered = String(name || "").toLowerCase();
  return PROPERTY_ATTRIBUTE_CANONICAL.get(lowered) || name;
}

async function walkFiles(rootPath, sink) {
  let entries = [];
  try {
    entries = await fs.readdir(rootPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const absolute = path.join(rootPath, entry.name);
    if (entry.isDirectory()) {
      // eslint-disable-next-line no-await-in-loop
      await walkFiles(absolute, sink);
      continue;
    }
    if (!entry.isFile()) continue;
    sink.push(absolute);
  }
}

function createDefaultCatalog(versionDir) {
  return {
    schemaVersion: "1.0",
    generatedAt: new Date().toISOString(),
    versionDir,
    sources: [
      "URP/Core package scan",
      "Unity ShaderLab reference",
      "Unity pragma directives reference",
      "Microsoft HLSL reference",
    ],
    extensions: {
      fullSemantic: [".shader", ".hlsl", ".hlsli", ".cginc", ".compute", ".urtshader"],
      phase2: [".raytrace"],
      tokenOnly: [".shadergraph", ".shadersubgraph"],
    },
    keywords: {
      hlsl: {
        core: [...DEFAULT_HLSL_CORE],
        qualifiers: [...DEFAULT_HLSL_QUALIFIERS],
        types: [...DEFAULT_HLSL_TYPES],
        interpolation: [...DEFAULT_HLSL_INTERPOLATION],
        attributes: [...DEFAULT_HLSL_ATTRIBUTES],
      },
      shaderlab: {
        commands: [...DEFAULT_SHADERLAB_COMMANDS],
        propertyAttributes: [...DEFAULT_PROPERTY_ATTRIBUTES],
      },
      pragmaDirectives: [...DEFAULT_PRAGMA_DIRECTIVES],
      semantics: [...DEFAULT_SEMANTICS],
    },
    definitions: {
      symbolKinds: [
        "function",
        "macro",
        "struct",
        "field",
        "cbuffer",
        "parameter",
        "variable",
        "type-alias",
        "pragma",
        "include",
        "pass",
        "subshader",
        "properties",
        "intrinsic",
        "semantic",
        "unity-macro",
        "unity-shader-variable",
      ],
      builtinKinds: ["intrinsic", "semantic", "unity-macro", "unity-shader-variable"],
      referenceKinds: ["definition", "read", "write", "call", "include", "attribute"],
    },
  };
}

function ensureUniqueSorted(list) {
  return [...new Set(list.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
}

async function collectFromPackages(unityProjectRoot, catalog) {
  const packageRoots = [
    path.join(unityProjectRoot, "Packages", "com.unity.render-pipelines.universal"),
    path.join(unityProjectRoot, "Packages", "com.unity.render-pipelines.core"),
  ];
  const files = [];
  for (const pkg of packageRoots) {
    if (!(await exists(pkg))) continue;
    // eslint-disable-next-line no-await-in-loop
    await walkFiles(pkg, files);
  }

  const shaderLike = files.filter((absolute) => {
    const ext = path.extname(absolute).toLowerCase();
    return [
      ".shader",
      ".hlsl",
      ".hlsli",
      ".cginc",
      ".compute",
      ".urtshader",
      ".raytrace",
      ".shadergraph",
      ".shadersubgraph",
    ].includes(ext);
  });

  for (const absolute of shaderLike) {
    const ext = path.extname(absolute).toLowerCase();
    if (!catalog.extensions.fullSemantic.includes(ext)
      && !catalog.extensions.phase2.includes(ext)
      && !catalog.extensions.tokenOnly.includes(ext)) {
      if (ext === ".raytrace") {
        pushUnique(catalog.extensions.phase2, ext);
      } else if (ext === ".shadergraph" || ext === ".shadersubgraph") {
        pushUnique(catalog.extensions.tokenOnly, ext);
      } else {
        pushUnique(catalog.extensions.fullSemantic, ext);
      }
    }

    if (ext !== ".shader" && ext !== ".hlsl" && ext !== ".hlsli" && ext !== ".cginc" && ext !== ".compute" && ext !== ".urtshader") {
      continue;
    }

    let text = "";
    try {
      // eslint-disable-next-line no-await-in-loop
      text = await fs.readFile(absolute, "utf8");
    } catch {
      continue;
    }
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    let propertiesState = "outside"; // outside | await-brace | inside
    let propertiesDepth = 0;

    for (const rawLine of lines) {
      const line = stripLineComment(rawLine);
      const trimmed = line.trim();
      let enteredPropertiesThisLine = false;

      if (propertiesState === "outside" && /^\s*Properties\b/.test(line)) {
        if (line.includes("{")) {
          propertiesState = "inside";
          propertiesDepth = countChar(line, "{") - countChar(line, "}");
          enteredPropertiesThisLine = true;
        } else {
          propertiesState = "await-brace";
          propertiesDepth = 0;
        }
      }

      if (!enteredPropertiesThisLine && propertiesState === "await-brace" && line.includes("{")) {
        propertiesState = "inside";
        propertiesDepth = countChar(line, "{") - countChar(line, "}");
        enteredPropertiesThisLine = true;
      }

      if (propertiesState === "inside") {
        if (!enteredPropertiesThisLine) {
          propertiesDepth += countChar(line, "{");
          propertiesDepth -= countChar(line, "}");
        }
        if (propertiesDepth <= 0) {
          propertiesState = "outside";
          propertiesDepth = 0;
        }
      }

      const pragma = /^\s*#\s*pragma\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(trimmed);
      if (pragma) {
        pushUnique(catalog.keywords.pragmaDirectives, pragma[1].toLowerCase());
      }

      const leadingAttributes = parseLeadingAttributes(line);
      for (const attr of leadingAttributes) {
        const lowered = attr.toLowerCase();
        const startsUpper = /^[A-Z]/.test(attr);
        const shouldTreatAsProperty = propertiesState === "inside"
          || KNOWN_PROPERTY_ATTRIBUTE_SET.has(lowered)
          || (startsUpper && !KNOWN_HLSL_ATTRIBUTE_SET.has(lowered));
        if (shouldTreatAsProperty) {
          pushUnique(catalog.keywords.shaderlab.propertyAttributes, canonicalPropertyAttribute(attr));
        } else {
          pushUnique(catalog.keywords.hlsl.attributes, lowered);
        }
      }

      const semanticRegex = /:\s*(SV_[A-Za-z0-9_]+|TEXCOORD\d+|COLOR\d*|POSITIONT?|NORMAL|TANGENT|BINORMAL|BLENDINDICES\d*|BLENDWEIGHTS?\d*|VFACE|VPOS|DEPTH\d*|SAMPLE\d*|FOG|PSIZE)/g;
      let semanticMatch = null;
      while ((semanticMatch = semanticRegex.exec(line)) !== null) {
        pushUnique(catalog.keywords.semantics, semanticMatch[1]);
      }

      const shaderlabCommand = /^\s*(Shader|Properties|Category|SubShader|Pass|UsePass|GrabPass|Tags|PackageRequirements|LOD|Cull|ZClip|Blend|BlendOp|AlphaToMask|Conservative|ColorMask|ZTest|ZWrite|Offset|Stencil|HLSLINCLUDE|HLSLPROGRAM|ENDHLSL|CGINCLUDE|CGPROGRAM|ENDCG|Fallback|FallBack|CustomEditor|Name)\b/.exec(line);
      if (shaderlabCommand) {
        pushUnique(catalog.keywords.shaderlab.commands, shaderlabCommand[1]);
      }
    }
  }

  catalog.extensions.fullSemantic = ensureUniqueSorted(catalog.extensions.fullSemantic);
  catalog.extensions.phase2 = ensureUniqueSorted(catalog.extensions.phase2);
  catalog.extensions.tokenOnly = ensureUniqueSorted(catalog.extensions.tokenOnly);
  catalog.keywords.hlsl.attributes = ensureUniqueSorted(catalog.keywords.hlsl.attributes);
  catalog.keywords.shaderlab.commands = ensureUniqueSorted(catalog.keywords.shaderlab.commands);
  catalog.keywords.shaderlab.propertyAttributes = ensureUniqueSorted(catalog.keywords.shaderlab.propertyAttributes);
  catalog.keywords.pragmaDirectives = ensureUniqueSorted(catalog.keywords.pragmaDirectives);
  catalog.keywords.semantics = ensureUniqueSorted(catalog.keywords.semantics);
}

// The viewer bundles this file (language/catalog.ts).
const CATALOG_PATH = ["libs", "engine", "data", "unity-language-catalog.json"];

export async function collectUnityLanguageCatalog({ repoRoot, unityProjectRoot, versionDir }) {
  const catalog = createDefaultCatalog(versionDir);
  await collectFromPackages(unityProjectRoot, catalog);
  const outPath = path.join(repoRoot, ...CATALOG_PATH);
  await fs.writeFile(outPath, `${JSON.stringify(catalog, null, 2)}\n`, "utf8");
  return outPath;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, "..");
  const outPath = await collectUnityLanguageCatalog({
    repoRoot,
    unityProjectRoot: path.resolve(args.unityProjectRoot),
    versionDir: args.versionDir,
  });
  process.stdout.write(`[collect-unity-language-catalog] wrote ${toPosix(path.relative(repoRoot, outPath))}\n`);
}

function isDirectExecution() {
  const entryPath = process.argv[1];
  if (!entryPath) return false;
  try {
    return path.resolve(entryPath) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  main().catch((error) => {
    process.stderr.write(`[collect-unity-language-catalog] error: ${String(error?.stack ?? error)}\n`);
    process.exitCode = 1;
  });
}
