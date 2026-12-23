// What each image of the README shows. It runs inside VS Code, in the window
// that capture-images.mjs opens on a real project, and asks it for a picture
// of the window when a scene is set.
import * as vscode from "vscode";
import type { Dashboard } from "../../src/dashboard";
import type { PageMessage } from "../../src/page";
import { activateExtension, projectFile } from "../../tests/e2e/extension";
import { waitFor } from "../../tests/e2e/harness";
import { rowOf, setValue, statusItems, waitForSidebar } from "../../tests/e2e/sidebar";

type Shown = ReturnType<Dashboard["shown"]>;
const run = vscode.commands.executeCommand;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dashboard = (message?: PageMessage) => run<Shown>("unityShader.dashboard", message);
const waitForDashboard = (accept: (shown: Shown) => boolean, what: string) => waitFor(() => dashboard(), accept, what, 60_000);
const sources = (...name: string[]) => projectFile("Assets", "Shaders", ...name);

export async function scenes(take: (name: string, hover?: string, widget?: string) => Promise<void>): Promise<void> {
  /** `hover`: a word of the editor to rest the mouse on. `widget`: the selector of what has to be on the screen. */
  const picture = async (name: string, hover?: string, widget?: string) => {
    await run("notifications.clearAll");
    await take(name, hover, widget);
  };
  const shader = sources("Crystal.shader");
  const document = await vscode.workspace.openTextDocument(shader);
  const original = document.getText();
  /** The place of `text`, `add` characters into it. */
  const at = (text: string, add = 0) => {
    const offset = document.getText().indexOf(text);
    if (offset < 0) throw new Error(`${text} is not in the shader`);
    return document.positionAt(offset + add);
  };
  const show = async (text: string, add = 0, top?: string) => {
    const place = at(text, add);
    const editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(place, place), preview: false });
    if (top) editor.revealRange(new vscode.Range(at(top), at(top)), vscode.TextEditorRevealType.AtTop);
    await pause(700);
    return editor;
  };
  const restore = async () => {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(shader, new vscode.Range(0, 0, document.lineCount, 0), original);
    await vscode.workspace.applyEdit(edit);
    await document.save();
    await pause(500);
  };

  await activateExtension();
  await run("workbench.view.extension.unityShader");
  await show("Shader \"Samples");
  await waitFor(statusItems, ({ index }) => index?.state === "ready", "the index is ready", 120_000);
  await waitForSidebar(({ shader: { html } }) => html.includes("Crystal.shader"), "the sidebar shows the shader");

  // The shader's panel on the right, beside the code: "Move View" and its third place, the secondary side bar.
  const moved = run("workbench.action.moveFocusedView", "unityShader.shader");
  await pause(600);
  await run("workbench.action.quickOpenSelectNext");
  await run("workbench.action.quickOpenSelectNext");
  await run("workbench.action.acceptSelectedQuickOpenItem");
  await moved;
  await pause(800);

  // What a macro becomes, code that is not compiled and the pass's keywords.
  await setValue("group:_ _RIM", true);
  await waitForSidebar((now) => rowOf(now, "_RIM")?.value === "On", "the rim light is on");
  await show("SAMPLE_TEXTURE2D", 0, "#pragma vertex Vertex");
  await picture("macro", "SAMPLE_TEXTURE2D");

  await show("#pragma shader_feature_local_fragment", 0, "Name \"ForwardLit\"");
  await picture("keywords");
  await run("unityShader.resetPreview");
  await waitForSidebar((now) => !rowOf(now, "_RIM")?.changed, "the keywords are as they were");

  // A function that no header of the pass has yet: it comes with its include.
  const editor = await show("return half4(color.rgb * lit", 0, "half3 normal = normalize");
  await editor.edit((edit) => edit.insert(at("return half4(color.rgb * lit"), "float depth = \n                "));
  const typed = at("float depth = \n", "float depth = ".length);
  editor.selection = new vscode.Selection(typed, typed);
  await run("type", { text: "SampleScene" });
  // The index follows the edits: the list is asked for again once it has them.
  await pause(1_000);
  await waitFor(statusItems, ({ index }) => index?.state === "ready", "the index is ready", 60_000);
  await run("hideSuggestWidget");
  await run("editor.action.triggerSuggest");
  await pause(1_500);
  await picture("completion", undefined, ".suggest-widget.visible .monaco-list-row");
  await run("hideSuggestWidget");
  await restore();

  // C# habits and an error, with what fixes them.
  await editor.edit((edit) => edit.insert(at("return half4(color.rgb * lit"), "Vector3 tint = Mathf.Lerp(color.rgb, lit, 0.5);\n                float2 flow = _Time.y * normal.xyzw;\n                "));
  await show("Vector3 tint", 2, "half3 normal = normalize");
  await waitFor(async () => vscode.languages.getDiagnostics(shader), (list) => list.length >= 2, "the problems are found", 20_000);
  await picture("diagnostics", "Mathf");
  await restore();

  // An error that only another keyword combination has.
  await editor.edit((edit) => edit.insert(at("Light extra ="), "lit += Wrap(normal);\n                    "));
  await document.save();
  await waitFor(async () => vscode.languages.getDiagnostics(shader), (list) => list.some(({ message }) => message.includes("Seen with")), "the variant's error is found", 90_000);
  await show("lit += Wrap", 7, "half3 normal = normalize");
  const [problem] = vscode.languages.getDiagnostics(shader).filter(({ message }) => message.includes("Seen with"));
  const actions = await run<vscode.CodeAction[]>("vscode.executeCodeActionProvider", shader, problem.range);
  const report = actions.find(({ command }) => command?.command === "unityShader.showVariantReport")!.command!;
  await run(report.command, ...report.arguments!);
  await pause(1_500);
  await picture("variants");
  await run("workbench.action.closeActiveEditor");
  await restore();
  await waitFor(async () => vscode.languages.getDiagnostics(shader), (list) => list.length === 0, "the error is gone", 90_000);

  // The pass as the compiler reads it, beside its source.
  await run("workbench.action.closeSidebar");
  await run("workbench.action.closeAuxiliaryBar");
  await show("Light light =", 0, "half4 Fragment");
  await run("unityShader.openPreprocessed", shader.toString(), at("Light light =").line);
  await pause(2_000);
  await picture("preprocessed");
  await run("workbench.action.closeEditorsInOtherGroups");
  await run("workbench.action.closeAllEditors");
  await run("workbench.view.extension.unityShader");

  const creating = run("unityShader.newShader", sources());
  await pause(1_200);
  // The groups after the pipeline's own come into view.
  for (let row = 0; row < 14; row++) await run("workbench.action.quickOpenSelectNext");
  await pause(300);
  await picture("new-shader");
  await run("workbench.action.closeQuickOpen");
  await creating;

  await show("GetMainLight(");
  await run("unityShader.openDashboard", "home");
  await waitForDashboard(({ html }) => html.includes("Shader sources"), "the home is filled");
  await pause(800);
  await picture("dashboard");

  const projectRoot = vscode.workspace.workspaceFolders![0].uri.fsPath;
  await run("unityShader.showInGraph", { projectRoot, file: "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl", program: null });
  await waitForDashboard(({ page, graph }) => page === "graph" && graph.files.length > 1, "the graph is drawn");
  await run("workbench.action.closeSidebar");
  await pause(2_500);
  await picture("graph");
  await run("workbench.view.extension.unityShader");

  await run("unityShader.openSymbols");
  await dashboard({ type: "set", key: "symbols:query", value: "main light" });
  await waitForDashboard(({ symbols }) => (symbols.found?.symbols.length ?? 0) > 0 && /light/i.test(symbols.html), "symbols are found");
  await run("unityShader.showSymbol", { projectRoot, name: "GetMainLight", kind: "function" });
  await waitForDashboard(({ symbols }) => (symbols.detail?.definitions.length ?? 0) > 0, "a symbol is shown");
  await pause(800);
  await picture("symbols");
}
