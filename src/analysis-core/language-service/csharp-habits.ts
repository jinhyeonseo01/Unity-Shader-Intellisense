// Names a Unity developer brings from C# into HLSL, with what HLSL writes
// instead. Diagnostics offer the replacement as a quick fix.

/** C# types and the HLSL type for them (URP writes colors as `half4`). */
export const CSHARP_TYPES: Readonly<Record<string, string>> = {
  Vector2: "float2", Vector3: "float3", Vector4: "float4",
  Vector2Int: "int2", Vector3Int: "int3",
  Color: "half4", Color32: "half4",
  Matrix4x4: "float4x4", Quaternion: "float4",
};

/** C# static members (`Class.Member`) and the HLSL for them. */
export const CSHARP_MEMBERS: Readonly<Record<string, string>> = {
  "Mathf.Abs": "abs", "Mathf.Acos": "acos", "Mathf.Asin": "asin", "Mathf.Atan": "atan", "Mathf.Atan2": "atan2",
  "Mathf.Ceil": "ceil", "Mathf.Clamp": "clamp", "Mathf.Clamp01": "saturate", "Mathf.Cos": "cos", "Mathf.Exp": "exp",
  "Mathf.Floor": "floor", "Mathf.Lerp": "lerp", "Mathf.Log": "log", "Mathf.Log10": "log10", "Mathf.Max": "max",
  "Mathf.Min": "min", "Mathf.Pow": "pow", "Mathf.Round": "round", "Mathf.Sign": "sign", "Mathf.Sin": "sin",
  "Mathf.SmoothStep": "smoothstep", "Mathf.Sqrt": "sqrt", "Mathf.Tan": "tan", "Mathf.PI": "PI",
  "Vector2.Dot": "dot", "Vector3.Dot": "dot", "Vector4.Dot": "dot",
  "Vector2.Distance": "distance", "Vector3.Distance": "distance", "Vector4.Distance": "distance",
  "Vector2.Lerp": "lerp", "Vector3.Lerp": "lerp", "Vector4.Lerp": "lerp", "Color.Lerp": "lerp",
  "Vector3.Cross": "cross", "Vector3.Normalize": "normalize", "Vector3.Reflect": "reflect",
  "Vector3.Max": "max", "Vector3.Min": "min",
  "Time.time": "_Time.y", "Time.deltaTime": "unity_DeltaTime.x",
};
