// The extension's settings as its pages show and change them: VS Code keeps the
// values, and a change goes to where a value already is.
import { ConfigurationTarget, Uri, workspace } from "vscode";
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

/** The value of a setting for the shader files of a project, and where it is set; null where it is the default. */
export function readSetting<T>(key: string, projectRoot?: string): { value: T | undefined; place: SettingPlace | null; language: boolean } {
  const settings = configuration(projectRoot);
  const found = settings.inspect<T>(key);
  // A window with one folder has that folder's settings as the workspace's too.
  const folders = workspace.workspaceFile !== undefined;
  // A value for a language goes before any for all files.
  const places: [SettingPlace, boolean, T | undefined][] = [
    ["folder", true, found?.workspaceFolderLanguageValue], ["workspace", true, found?.workspaceLanguageValue], ["user", true, found?.globalLanguageValue],
    ["folder", false, found?.workspaceFolderValue], ["workspace", false, found?.workspaceValue], ["user", false, found?.globalValue],
  ];
  const [place, language] = places.find(([at, , value]) => value !== undefined && (folders || at !== "folder")) ?? [null, false];
  return { value: settings.get<T>(key), place, language };
}

/** `otherwise`: where the value goes when there is none yet. `undefined` removes the one that counts. */
export async function writeSetting(key: string, value: unknown, projectRoot?: string, otherwise: SettingPlace = "user"): Promise<void> {
  const { place, language } = readSetting(key, projectRoot);
  await configuration(projectRoot).update(key, value, TARGETS[place ?? otherwise], language);
}
