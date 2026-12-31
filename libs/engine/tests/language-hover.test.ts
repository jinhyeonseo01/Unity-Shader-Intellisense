import assert from "node:assert/strict";
import { test } from "node:test";
import catalog from "../data/unity-language-catalog.json" with { type: "json" };
import { LanguageService } from "../src/language-service/language-service";
import { PASS_TAGS, SHADERLAB_COMMANDS, SHADERLAB_PAGES, shaderLabValues, SUBSHADER_TAGS, type ShaderLabContext } from "../src/shaderlab/shaderlab-tables";
import { INTERPOLATION_MODIFIERS } from "../src/hlsl/modifiers";
import { builtinDescription } from "../src/types/builtin-docs";

const SHADER = `Shader "Demo/Words" {
  Properties {
    [Toggle(_RIM)] [HDR] _Rim ("Rim", Float) = 1
    [KeywordEnum(None, Add)] _Overlay ("Overlay", Float) = 0
  }
  SubShader {
    Tags { "RenderType" = "Opaque" "Queue" = "Transparent+100" }
    Pass {
      Tags { "LightMode" = "UniversalForward" }
      Cull Off
      ZWrite On
      ZTest [_Rim]
      Blend SrcAlpha OneMinusSrcAlpha, One Zero
      ColorMask RGB
      Stencil { Ref 1 Comp Less Pass Replace }
      HLSLPROGRAM
      #pragma target 4.5
      #pragma vertex vert
      #pragma fragment frag
      #pragma multi_compile_fog
      #pragma shader_feature_local_fragment _RIM
      float4 vert(float3 at : POSITION, float2 uv : TEXCOORD1, uint id : SV_VertexID) : SV_POSITION { return float4(at, 1); }
      float4 frag() : SV_Target0 {
        float sum = 0; float weights[4]; int loop = 0;
        [unroll(4)] for (int i = 0; i < 4; i++) sum += weights[loop];
      #if 0
        [branch] if (sum > 0) sum = sum ? 1 : color;
      #endif
        return sum;
      }
      ENDHLSL
    }
  }
}`;

function hovers(id: string, text: string) {
  const service = new LanguageService({
    fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  service.setDocument(id, text, 1);
  const lines = text.split("\n");
  /** The answer at the first letter of `word` on the line that has `context`. */
  return (context: string, word = context) => {
    const line = lines.findIndex((entry) => entry.includes(context));
    return service.hover(id, { line: line + 1, col: lines[line].indexOf(context) + context.indexOf(word) + 1 }, { keywords: [], host: null });
  };
}

test("the words of ShaderLab and HLSL are described where they stand", async () => {
  const hover = hovers("Assets/Words.shader", SHADER);
  const key = async (context: string, word?: string) => (await hover(context, word))?.describedAs;
  assert.equal(await key("[Toggle(_RIM)]", "Toggle"), "[Toggle]");
  assert.equal(await key("[HDR]", "HDR"), "[HDR]");
  assert.equal(await key("[KeywordEnum", "KeywordEnum"), "[KeywordEnum]");
  assert.equal(await key('"RenderType"', "RenderType"), "tag RenderType");
  assert.equal(await key('"Opaque"', "Opaque"), "tag RenderType");
  assert.equal(await key('"Transparent+100"', "Transparent"), "tag Queue=Transparent");
  assert.equal(await key('"UniversalForward"', "Universal"), "tag LightMode=UniversalForward");
  assert.equal(await key("Cull Off", "Off"), "Cull Off");
  assert.equal(await key("ZWrite On", "On"), "ShaderLab ZWrite");
  assert.equal(await key("OneMinusSrcAlpha"), "Blend OneMinusSrcAlpha");
  assert.equal(await key("ColorMask RGB", "RGB"), "ShaderLab ColorMask");
  assert.equal(await key("Pass {", "Pass"), "ShaderLab Pass");
  assert.equal(await key("Pass Replace", "Pass"), "Stencil Pass");
  assert.equal(await key("Pass Replace", "Replace"), "StencilOp Replace");
  assert.equal(await key("Comp Less", "Less"), "Compare Less");
  assert.equal(await key("target 4.5", "target"), "#pragma target");
  assert.equal(await key("fragment frag", "fragment"), "#pragma fragment");
  assert.equal(await key("shader_feature_local_fragment"), "#pragma shader_feature_local_stage");
  assert.equal(await key(": POSITION", "POSITION"), "semantic POSITION");
  assert.equal(await key("TEXCOORD1"), "semantic TEXCOORD");
  assert.equal(await key("SV_POSITION"), "semantic SV_Position");
  assert.equal(await key("SV_Target0"), "semantic SV_Target");
  assert.equal(await key("[unroll(4)]", "unroll"), "[unroll]");
  assert.equal(await key("[branch]", "branch"), "[branch]");
  assert.equal((await hover("multi_compile_fog"))?.title, "#pragma multi_compile_fog\n// FOG_EXP FOG_EXP2 FOG_LINEAR");
  assert.equal((await hover("[unroll(4)]", "unroll"))?.title, "[unroll(4)]");
  // A name, or a value of `?:`, that is spelled like one of them.
  assert.equal(await key("weights[loop]", "loop"), undefined);
  assert.equal(await key(": color", "color"), undefined);
});

test("a header that nothing includes has the same words", async () => {
  const hover = hovers("Assets/Lib.hlslinc", "#include_with_pragmas \"A.hlsl\"\n#pragma multi_compile _ _SOFT\nstruct V { float4 at : SV_POSITION; };");
  assert.equal((await hover("include_with_pragmas"))?.describedAs, "#include_with_pragmas");
  assert.equal((await hover("multi_compile"))?.describedAs, "#pragma multi_compile");
  assert.equal((await hover("SV_POSITION"))?.describedAs, "semantic SV_Position");
});

test("a modifier of the interpolation is described, and a name that is spelled like one is not", async () => {
  const hover = hovers("Assets/Lib.hlsl", "struct V { linear noperspective centroid float4 at : SV_POSITION; sample float a : A; };\nfloat F(float sample) { return sample; }");
  assert.deepEqual([(await hover("noperspective"))?.describedAs, (await hover("sample float a", "sample"))?.describedAs], ["modifier noperspective", "modifier sample"]);
  assert.equal((await hover("return sample", "sample"))?.kind, "parameter");
});

test("every word that completion offers is described", () => {
  const missing = (keys: string[]) => keys.filter((key) => !builtinDescription(key));
  // Unity's reference and Microsoft's say nothing of these.
  const unknown = ["debug", "extended_structured_buffer_bindings", "multi_compile_shadowcollector"];
  assert.deepEqual(missing(catalog.keywords.pragmaDirectives.filter((name) => !unknown.includes(name))
    .map((name) => `#pragma ${name.replace(/_(?:vertex|fragment)$/, "_stage")}`)), []);
  assert.deepEqual(missing(INTERPOLATION_MODIFIERS.map((name) => `modifier ${name}`)), []);
  assert.deepEqual(missing(catalog.keywords.hlsl.attributes.map((name) => `[${name}]`)), []);
  assert.deepEqual(missing(catalog.keywords.shaderlab.propertyAttributes.map((name) => `[${name}]`)), []);
  assert.deepEqual(missing([...Object.keys(SUBSHADER_TAGS), ...Object.keys(PASS_TAGS)].map((name) => `tag ${name}`)), []);
  assert.deepEqual(missing([...SUBSHADER_TAGS.Queue.map((name) => `tag Queue=${name}`), ...PASS_TAGS.LightMode.map((name) => `tag LightMode=${name}`)]), []);
  assert.deepEqual(missing(Object.keys(SHADERLAB_PAGES).map((name) => `ShaderLab ${name}`)), []);
  const values = (context: ShaderLabContext, command: string) => [...shaderLabValues(context, command, [])];
  assert.deepEqual(missing([...values("pass", "cull").map((name) => `Cull ${name}`), ...values("pass", "blend").map((name) => `Blend ${name}`),
    ...values("pass", "ztest").filter((name) => name !== "Off").map((name) => `Compare ${name}`), ...values("stencil", "pass").map((name) => `StencilOp ${name}`)]), []);
  assert.deepEqual(missing(SHADERLAB_COMMANDS.stencil.map(({ name }) => `Stencil ${name.replace(/(?:Front|Back)$/, "")}`)), []);
});
