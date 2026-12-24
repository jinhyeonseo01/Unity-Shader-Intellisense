// The extension's settings as its pages show and change them: VS Code keeps the
// values, and a change goes to where a value already is.
import { ConfigurationTarget, extensions, Uri, workspace } from "vscode";
import * as path from "node:path";

export type SettingPlace = "folder" | "workspace" | "user";
const TARGETS: Record<SettingPlace, ConfigurationTarget> = { folder: ConfigurationTarget.WorkspaceFolder, workspace: ConfigurationTarget.Workspace, user: ConfigurationTarget.Global };

const inside = (child: string, parent: string) => {
  const way = path.relative(parent, child);
  return way === "" || (!way.startsWith("..") && !path.isAbsolute(way));
};

/** Where the settings of a project are read: its workspace folder, which can also be a folder in the project. */
function scopeOf(projectRoot: string | undefined): Uri | undefined {
  if (projectRoot === undefined) return undefined;
  const root = Uri.file(projectRoot);
  return (workspace.getWorkspaceFolder(root) ?? workspace.workspaceFolders?.find(({ uri }) => inside(uri.fsPath, projectRoot)))?.uri;
}

const configuration = (projectRoot: string | undefined) => workspace.getConfiguration("unityShader", { uri: scopeOf(projectRoot), languageId: "hlsl" });

/** Where a setting has a value of the user's, the one that counts first. */
function placesOf(key: string, projectRoot: string | undefined): { place: SettingPlace; language: boolean }[] {
  const found = configuration(projectRoot).inspect(key);
  // A window with one folder has that folder's settings as the workspace's too.
  const folders = workspace.workspaceFile !== undefined;
  // A value for a language goes before any for all files.
  const places: [SettingPlace, boolean, unknown][] = [
    ["folder", true, found?.workspaceFolderLanguageValue], ["workspace", true, found?.workspaceLanguageValue], ["user", true, found?.globalLanguageValue],
    ["folder", false, found?.workspaceFolderValue], ["workspace", false, found?.workspaceValue], ["user", false, found?.globalValue],
  ];
  return places.filter(([place, , value]) => value !== undefined && (folders || place !== "folder")).map(([place, language]) => ({ place, language }));
}

/** The value of a setting for the shader files of a project, and where it is set; null where it is the default. */
export function readSetting<T>(key: string, projectRoot?: string): { value: T | undefined; standard: T | undefined; place: SettingPlace | null } {
  const settings = configuration(projectRoot);
  return { value: settings.get<T>(key), standard: settings.inspect<T>(key)?.defaultValue, place: placesOf(key, projectRoot)[0]?.place ?? null };
}

/** `otherwise`: where the value goes when there is none yet. */
export async function writeSetting(key: string, value: unknown, projectRoot?: string, otherwise: SettingPlace = "user"): Promise<void> {
  const { place, language } = placesOf(key, projectRoot)[0] ?? { place: otherwise, language: false };
  await configuration(projectRoot).update(key, value, TARGETS[place], language);
}

/** Every setting of the extension that has a value of the user's for the project. */
export function changedSettings(projectRoot?: string): string[] {
  const { properties } = extensions.getExtension("clerin.shader-intellisense-for-unity")!.packageJSON.contributes.configuration as { properties: object };
  return Object.keys(properties).map((id) => id.slice("unityShader.".length)).filter((key) => placesOf(key, projectRoot).length);
}

/** Takes the values away from all places: under that of a workspace there can be one of the user. */
export async function resetSettings(keys: readonly string[], projectRoot?: string): Promise<void> {
  for (const key of keys) for (const { place, language } of placesOf(key, projectRoot)) await configuration(projectRoot).update(key, undefined, TARGETS[place], language);
}
