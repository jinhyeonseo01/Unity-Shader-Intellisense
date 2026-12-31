// A Unity project without packages, for what does not depend on them.
import type { TestContext } from "node:test";
import { fixtureTree, unityProject } from "../../../libs/language-server/tests/fixture-tree";

/** A shader whose fragment function is `body`. */
export const shader = (body: string, pragmas = "") => `Shader "Test/Small"
{
    SubShader
    {
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            ${pragmas}
            #include "Lib.hlsl"
            float4 vert(float4 p : POSITION) : SV_POSITION { return p; }
            float4 frag() : SV_Target
            {
                ${body}
            }
            ENDHLSL
        }
    }
}
`;
export const GOOD = shader("return Scaled(1);");
/** Line 15 calls what there is not. */
export const BAD = shader("return Scaeld(1);");
export const LIB = "float Scaled(float x) { return x; }\n";

/** `files`: by their path in Assets. */
export const smallProject = (t: TestContext, files: Record<string, string>): string =>
  fixtureTree(t, { ...unityProject(""), "Assets/Lib.hlsl": LIB, ...Object.fromEntries(Object.entries(files).map(([file, text]) => [`Assets/${file}`, text])) });
