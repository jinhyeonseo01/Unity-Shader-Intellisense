import { commands, Range, Uri, ViewColumn, window } from "vscode";
import type { Elsewhere } from "./shader-context";

/** The column of the code, so that a page beside it stays in sight. */
const editorColumn = () => window.visibleTextEditors.find(({ viewColumn }) => viewColumn !== undefined)?.viewColumn ?? ViewColumn.Active;

/** Show a place (0-based) of a file in the editor. */
export async function openFile(uri: Uri, line = 0, character = 0, viewColumn = editorColumn()): Promise<void> {
  // A file that is no text has another editor.
  await window.showTextDocument(uri, { viewColumn, selection: new Range(line, character, line, character) }).then(undefined, () => commands.executeCommand("vscode.open", uri));
}

/** Opens the project with its file in a window of its own; this one stays as it is. */
export const OPEN_FILE_PROJECT = "unityShader.openFileProject";
export async function openFileProject({ root, uri }: Elsewhere): Promise<void> {
  await commands.executeCommand("vscode.openFolder", Uri.file(root), { forceNewWindow: true, filesToOpen: [Uri.parse(uri)] });
}
