// Whose a diagnostic is and what its code tells of it, for all that treat some
// of them alike.

/** The name editors show beside the analyzer's diagnostics. */
export const SOURCE = "unity-shader";
/** The name beside those that are not in what the document is shown under. */
export const VARIANT_SOURCE = "unity-shader variant";
/** The name beside those of Unity's compiler; the client counts both by it. */
export const UNITY_SOURCE = "unity";

type Codes = ReadonlySet<unknown>;

/** A header uses what nothing before its include declares. Its range is the include. */
export const HEADER_NEEDS = "HLSL_HEADER_NEEDS";
/** The engine found no declaration of the name in the range. A missing include can explain it. */
export const NOT_DECLARED: Codes = new Set(["HLSL_UNRESOLVED", "HLSL_UNKNOWN_TYPE"]);
/** Any code whose range is a name that a compiler refuses as undeclared. */
export const NAME_NOT_DECLARED: Codes = new Set([...NOT_DECLARED, "HLSL_NOT_INCLUDED", "SL_MISSING_VARIABLE"]);
/** Those that an include can solve. The variable of a property can also be in a header the project's shaders share. */
export const SOLVED_BY_INCLUDE: Codes = new Set(["HLSL_NOT_INCLUDED", "SL_MISSING_VARIABLE", HEADER_NEEDS]);
/** What a header without its shader has for every name and macro that the shader declares before it. */
export const NEED_SHADER: Codes = new Set([...NOT_DECLARED, "HLSL_PARSE"]);
/** Those whose warnings the setting `unityShader.diagnostics.unresolved` is about. An error of theirs stays one: no compiler reads on. */
export const SET_BY_USER: Codes = new Set(["HLSL_UNRESOLVED", HEADER_NEEDS]);
