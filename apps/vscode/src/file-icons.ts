// The icons of shader files in the sidebar's trees, one per kind of file. Most
// file icon themes give all of them the same one, or none.
import { ThemeIcon, Uri } from "vscode";

const KINDS: Record<string, string> = {
  shader: "shader", hlsl: "hlsl", hlsli: "hlsl", hlslinc: "hlsl", compute: "compute", cginc: "cginc", raytrace: "raytrace", urtshader: "raytrace",
  shadergraph: "shadergraph",
};

export type FileIcon = (name: string) => Uri | ThemeIcon;

export const fileIcons = (extensionUri: Uri): FileIcon => (name) => {
  const kind = KINDS[name.slice(name.lastIndexOf(".") + 1).toLowerCase()];
  return kind ? Uri.joinPath(extensionUri, "media", `file-${kind}.svg`) : ThemeIcon.File;
};

/** As the e2e tests read an icon. */
export const iconName = (icon: unknown): string => icon instanceof ThemeIcon ? icon.id : icon instanceof Uri ? icon.path.slice(icon.path.lastIndexOf("/") + 1) : "";
