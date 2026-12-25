// The engine's platforms as Unity's compiler takes them: a
// ShaderCompilerPlatform and a BuildTarget. Whether the editor has the module
// of the target is for Unity to say.
export type UnityPlatform = { platform: string; target: string };

const PLATFORMS: Readonly<Record<string, readonly [platform: string, target: string]>> = {
  "d3d11": ["D3D", "StandaloneWindows64"],
  "d3d12": ["D3D12", "StandaloneWindows64"],
  "vulkan-windows": ["Vulkan", "StandaloneWindows64"],
  "glcore-windows": ["OpenGLCore", "StandaloneWindows64"],
  "gles3-windows": ["GLES3x", "StandaloneWindows64"],
  "vulkan-linux": ["Vulkan", "StandaloneLinux64"],
  "glcore-linux": ["OpenGLCore", "StandaloneLinux64"],
  "vulkan-android": ["Vulkan", "Android"],
  "gles3-android": ["GLES3x", "Android"],
  "metal-ios": ["Metal", "iOS"],
  "metal-macos": ["Metal", "StandaloneOSX"],
  "metal-tvos": ["Metal", "tvOS"],
  "metal-visionos": ["Metal", "VisionOS"],
  "d3d11-uwp": ["D3D", "WSAPlayer"],
  "d3d12-uwp": ["D3D12", "WSAPlayer"],
  "webgpu-web": ["WebGPU", "WebGL"],
  "gles3-web": ["GLES3x", "WebGL"],
  "ps5": ["PS5", "PS5"],
  "switch": ["Switch", "Switch"],
  "gamecore-xboxseries": ["GameCoreXboxSeries", "GameCoreXboxSeries"],
};

/** Null for a platform that Unity compiles by settings the request cannot tell. */
export function unityPlatform(id: string): UnityPlatform | null {
  const known = PLATFORMS[id];
  return known ? { platform: known[0], target: known[1] } : null;
}
