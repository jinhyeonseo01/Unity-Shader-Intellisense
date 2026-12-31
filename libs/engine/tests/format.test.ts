import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { applyEdits, formatEdits, type FormatOptions } from "../src/language-service/format";
import { SourceFile } from "../src/text/source-file";

const SPACES: FormatOptions = { tabSize: 4, insertSpaces: true, maxEmptyLines: 1 };

function format(text: string, fileId = "Assets/A.hlsl", options = SPACES): string {
  const file = new SourceFile(fileId, text);
  const edits = formatEdits(file, options);
  assert.ok(edits, "the formatted code would differ");
  const result = applyEdits(file.text, edits);
  assert.deepEqual(formatEdits(new SourceFile(fileId, result), options), [], `formatting twice changes it again:\n${result}`);
  return result;
}

test("keeps as many empty lines in a row as asked, and those of a comment and a macro", () => {
  const text = "float a;\n\n  \n\nfloat b;\n\nfloat c;\n/* 1\n\n\n\n2 */\n#define M 1 \\\n\n\nfloat d;\n";
  const kept = (maxEmptyLines: number) => format(text, "Assets/A.hlsl", { ...SPACES, maxEmptyLines });
  const comment = "/* 1\n\n\n\n2 */\n#define M 1 \\\n\n";
  assert.equal(kept(0), `float a;\nfloat b;\nfloat c;\n${comment}float d;\n`);
  assert.equal(kept(1), `float a;\n\nfloat b;\n\nfloat c;\n${comment}\nfloat d;\n`);
  assert.equal(kept(2), `float a;\n\n\nfloat b;\n\nfloat c;\n${comment}\nfloat d;\n`);
});

test("indents a shader and its program by their blocks", () => {
  assert.equal(format(`Shader "A" {
Properties
{
_Color ("Color", Color)=(1,1,1,1)
}
  SubShader {
      Tags { "RenderType"="Opaque" }
      Pass
      {
  HLSLPROGRAM
      #pragma vertex vert
      float4 vert(float3 p:POSITION):SV_POSITION
      {
      if(p.x>0)
      return 0;
      else
      {
      return float4(p,1);
      }
      }
  ENDHLSL
      }
  }
}


`, "Assets/A.shader"), `Shader "A" {
    Properties
    {
        _Color ("Color", Color)=(1,1,1,1)
    }
    SubShader {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            float4 vert(float3 p:POSITION):SV_POSITION
            {
                if (p.x>0)
                    return 0;
                else
                {
                    return float4(p, 1);
                }
            }
            ENDHLSL
        }
    }
}
`);
});

test("spaces operators and commas, but no sign, template, cast or directive", () => {
  assert.equal(format(`#define F(a,b) a*b
float a=-1,b=(float)-x;
StructuredBuffer<float4> s;
float c=a*b+c/2-1e-5,d   = x&&y||z==1;
for(int i=0;i<4;i++)a+=-i;
return -a; // a,b=c
`), `#define F(a,b) a*b
float a = -1, b = (float)-x;
StructuredBuffer<float4> s;
float c = a * b + c / 2 - 1e-5, d   = x && y || z == 1;
for (int i = 0;i<4;i++)a += -i;
return -a; // a,b=c
`);
});

test("keeps a statement's further lines beside its first, and what a comment or macro holds", () => {
  assert.equal(format(`void f(float a,
       float b)
{
float x = a
        + b;   
/* one
     two */
float y; // first
         // second


#define G(x) \\
  (x + \\
     1)
}
`), `void f(float a,
       float b)
{
    float x = a
            + b;
    /* one
         two */
    float y; // first
             // second

#define G(x) \\
  (x + \\
     1)
}
`);
});

test("follows the file's way with conditionals, macros without a semicolon and cases", () => {
  const written = `CBUFFER_START(UnityPerMaterial)
    float a;
CBUFFER_END

#if defined(_A)
    #define B 1
    float b;
#else
    float c;
#endif

half4 f(int i)
{
    UNITY_SETUP_INSTANCE_ID(i);
#ifdef _A
    i++;
#endif
    #ifdef _B
        if (i)
            i--;
        else
    #endif
    [unroll]
    for (int x = 0; x < 2; x++)
    for (int y = 0; y < 2; y++)
    {
        i += x;
    }
    switch (i)
    {
        case 0:
        case 1:
            return 0;
        default:
        {
            i = 1;
        }
        break;
    }
    static const float k[2] =
    {
        1,
        2
    };
    return k[0];
}
`;
  assert.equal(format(written), written);
});

test("counts a block that each branch opens once, and leaves the lines whose depth no one knows", () => {
  assert.equal(format(`void f()
{
#if A
if (a) {
#else
if (b) {
#endif
x();
}
}
`), `void f()
{
#if A
    if (a) {
#else
    if (b) {
#endif
        x();
    }
}
`);
  const unknown = `void f()
{
#if A
  if (a) {
#endif
      x();
#if A
  }
#endif
`;
  assert.equal(format(`${unknown}y();
}
`), `${unknown}    y();
}
`);
  assert.equal(format("void f() {\n  if (a) {\n x=1;\n}\n"), "void f() {\n  if (a) {\n x = 1;\n}\n");
});

test("writes tabs where the editor does, and reads them at its width", () => {
  assert.equal(format("void f()\n{\n    a();\n\tb(1,\n\t  2);\n}", undefined, { ...SPACES, tabSize: 4, insertSpaces: false }), "void f()\n{\n\ta();\n\tb(1,\n\t  2);\n}\n");
});

test("leaves a backslash with a space after it, which joins no lines", () => {
  assert.equal(format("// path\\ \nfloat a;\n"), "// path\\ \nfloat a;\n");
});

test("formats every shader source of Unity to the same code, once and for all", () => {
  const root = path.join(import.meta.dirname, "../../../Packages");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => /\.(?:shader|hlsl|cginc|compute)$/.test(file));
  assert.ok(files.length > 500);
  for (const file of files) format(readFileSync(path.join(root, file), "utf8"), file);
});
