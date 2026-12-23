// The language features VS Code asks the server for, on the fixture's
// Features.shader and the header it includes in two passes. The header is
// analyzed in the ForwardLit pass (the index's rule picks a Forward pass),
// which defines FEATURE_SCALE before the include.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { ShownStatus } from "../../src/status-items";
import { activateExtension, colorsHeader, featuresHeader, featuresShader, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

/** The shader and its header open, the shader first so that the header has its host. */
async function openFeatures(): Promise<{ shader: vscode.TextDocument; header: vscode.TextDocument }> {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(featuresShader());
  const header = await vscode.workspace.openTextDocument(featuresHeader());
  return { shader, header };
}

/** The position of `text`'s `occurrence`-th appearance in the document, `offset` characters into it. */
function at(document: vscode.TextDocument, text: string, occurrence = 0, offset = 0): vscode.Position {
  let index = -1;
  for (let n = 0; n <= occurrence; n++) index = document.getText().indexOf(text, index + 1);
  assert.ok(index >= 0, `${text} #${occurrence} is in ${document.uri.path}`);
  return document.positionAt(index + offset);
}

// File system paths, whose drive letter VS Code writes one way whatever case the URI has.
const where = (locations: (vscode.Location | vscode.LocationLink)[]) =>
  locations.map((location) => ("uri" in location ? `${location.uri.fsPath}:${location.range.start.line + 1}` : `${location.targetUri.fsPath}:${location.targetRange.start.line + 1}`));

const definitions = (document: vscode.TextDocument, position: vscode.Position) =>
  vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>("vscode.executeDefinitionProvider", document.uri, position).then(where);

test("go to definition takes the overload a call uses; go to declaration lists every one and every branch", async () => {
  const { shader, header } = await openFeatures();
  assert.deepEqual(await definitions(shader, at(shader, "Scale(0.5)")), [`${featuresHeader().fsPath}:11`]);
  assert.deepEqual(await definitions(shader, at(shader, "Scale(float3")), [`${featuresHeader().fsPath}:16`]);
  assert.deepEqual(await definitions(shader, at(shader, "Grayscale")), [`${colorsHeader().fsPath}:4`]);
  // Only the host pass defines the scale the header uses.
  assert.deepEqual(await definitions(header, at(header, "FEATURE_SCALE")), [`${featuresShader().fsPath}:30`]);

  const declarations = (document: vscode.TextDocument, position: vscode.Position) =>
    vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>("vscode.executeDeclarationProvider", document.uri, position).then(where);
  assert.deepEqual(await declarations(shader, at(shader, "Scale(0.5)")), [`${featuresHeader().fsPath}:11`, `${featuresHeader().fsPath}:16`]);
  assert.deepEqual(await declarations(header, at(header, "FEATURE_REAL Scale")), [`${featuresHeader().fsPath}:5`, `${featuresHeader().fsPath}:7`]);
});

test("hover shows the declaration, its comment, where it is and the other overloads", async () => {
  const { shader } = await openFeatures();
  const hoverText = async (position: vscode.Position) => {
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", shader.uri, position);
    return hovers.flatMap((hover) => hover.contents.map((content) => (typeof content === "string" ? content : content.value))).join("\n");
  };
  // The parameter's type macro shows as the type it stands for in the pass.
  const scale = await hoverText(at(shader, "Scale(0.5)"));
  assert.match(scale, /```hlsl\nfloat Scale\(float value\)\n```/);
  assert.ok(scale.includes("Multiplies by the scale the pass defines"), scale);
  assert.match(scale, /\[Features\.hlsl:11\]\(<file:\/\/\/.*\/Assets\/Shaders\/Features\.hlsl#L11>\)/);
  assert.match(scale, /```hlsl\nfloat3 Scale\(float3 value\)\n```/);
  // A file of a package says which package holds it.
  assert.ok((await hoverText(at(shader, "Grayscale"))).includes("· com.example.shaders"));
});

const nameOf = ({ label }: vscode.CompletionItem) => (typeof label === "string" ? label : label.label);

test("completion offers the members of the expression's type and the names visible where the cursor is", async () => {
  const { shader } = await openFeatures();
  const completions = async (position: vscode.Position) =>
    (await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", shader.uri, position)).items;
  const kindOf = (items: vscode.CompletionItem[], label: string) => items.find((item) => nameOf(item) === label)?.kind;

  const members = await completions(at(shader, "surface.albedo =", 0, "surface.".length));
  assert.equal(kindOf(members, "albedo"), vscode.CompletionItemKind.Field);
  assert.equal(kindOf(members, "alpha"), vscode.CompletionItemKind.Field);
  // Every row shows its type, not only the selected one.
  const albedo = members.find((item) => nameOf(item) === "albedo");
  assert.deepEqual([(albedo?.label as vscode.CompletionItemLabel).description, albedo?.detail], ["float3", undefined]);

  const names = await completions(at(shader, "Scale(0.5)"));
  assert.equal(kindOf(names, "Scale"), vscode.CompletionItemKind.Function);
  assert.equal(kindOf(names, "surface"), vscode.CompletionItemKind.Variable);
  assert.equal(kindOf(names, "FEATURE_SCALE"), vscode.CompletionItemKind.Constant);
});

test("editor requests answer while indexing and reference search reports its local scope", async () => {
  const { shader } = await openFeatures();
  await vscode.window.showTextDocument(shader);
  const shown = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
  await waitFor(shown, ({ index }) => index?.state === "ready", "the initial project index is ready");

  const heavy = projectFile("Assets", "Shaders", "IndexWork.compute");
  const source = Array.from({ length: 4000 }, (_, n) => `float IndexWork${n}(float value) { return value + ${n}; }`).join("\n");
  try {
    await writeText(heavy, source);
    await waitFor(shown, ({ index }) => index?.state === "indexing" && index.total !== null && index.done < index.total,
      "the packaged worker reports files left to index", 10_000, 15);

    const call = at(shader, "Scale(0.5)");
    const member = at(shader, "surface.albedo =", 0, "surface.".length);
    const [locations, hovers, completions] = await Promise.all([
      definitions(shader, call),
      vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", shader.uri, call),
      vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", shader.uri, member),
    ]);
    const active = (await shown()).index;
    assert.equal(active?.state, "indexing");
    assert.deepEqual(locations, [`${featuresHeader().fsPath}:11`]);
    assert.ok(hovers.some(({ contents }) => contents.some((content) =>
      (typeof content === "string" ? content : content.value).includes("float Scale(float value)"))));
    assert.ok(completions.items.some((item) => nameOf(item) === "albedo" && item.kind === vscode.CompletionItemKind.Field));
    const local = await vscode.commands.executeCommand<vscode.Location[]>("vscode.executeReferenceProvider", shader.uri, call);
    assert.ok(where(local).includes(`${shader.uri.fsPath}:${call.line + 1}`));
    await waitFor(shown, ({ search }) => search?.kind === "references" && search.state === "indexing" && search.total === null,
      "the reference search reports it checked the current unit only");
    await waitFor(shown, ({ index }) => index?.state === "ready", "the worker publishes the finished index", 20_000);
  } finally {
    await vscode.workspace.fs.delete(heavy);
  }
});

test("the installed extension searches closed variant references and workspace symbols", async () => {
  await activateExtension();
  const library = projectFile("Assets", "Shaders", "ProjectRefShared.hlsl");
  const closed = projectFile("Assets", "Shaders", "ProjectRefClosed.shader");
  try {
    await writeText(library, "float ProjectRefExact(float x) { return x; }\nfloat3 ProjectRefExact(float3 x) { return x; }\n");
    await writeText(closed, [
      'Shader "Fixture/ProjectRef" { SubShader { Pass {',
      "HLSLPROGRAM",
      '#include "ProjectRefShared.hlsl"',
      "#pragma shader_feature_local _ A",
      "#pragma shader_feature_local _ B",
      "#if defined(A) && defined(B)",
      "float Wanted() { return ProjectRefExact(1.0); }",
      "float3 Other() { return ProjectRefExact(float3(1,2,3)); }",
      "#endif",
      "ENDHLSL",
      "} } }",
    ].join("\n"));
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(library));
    const symbols = () => vscode.commands.executeCommand<vscode.SymbolInformation[]>("vscode.executeWorkspaceSymbolProvider", "ProjectRefExact");
    const rows = await waitFor(symbols, (rows) => rows.length === 2, "workspace symbols include both declarations");
    assert.deepEqual(rows.map(({ location }) => location.range.start.line).sort(), [0, 1]);
    const findReferences = async () => {
      const locations = await vscode.commands.executeCommand<vscode.Location[]>(
        "vscode.executeReferenceProvider", library, at(editor.document, "ProjectRefExact"));
      return {
        closedReferences: where(locations).filter((loc) => loc.startsWith(closed.fsPath)),
        scope: (await vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems")).search,
      };
    };
    const { closedReferences } = await waitFor(findReferences, (result) => result.closedReferences.length > 0,
      "the reference provider returns the closed variant after the project files settle");
    assert.deepEqual(closedReferences, [`${closed.fsPath}:7`]);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await Promise.allSettled([vscode.workspace.fs.delete(library), vscode.workspace.fs.delete(closed)]);
  }
});

test("verified include completions and quick fixes use the correct program and clear the diagnostic", async () => {
  await activateExtension();
  const header = projectFile("Assets", "Shaders", "AutoIncludeDemo.hlsl");
  const uri = projectFile("Assets", "Shaders", "AutoIncludeDemo.shader");
  const include = '#include "Assets/Shaders/AutoIncludeDemo.hlsl"';
  const shader = (name: string) => [
    'Shader "Test/AutoInclude" { SubShader { Pass {',
    "HLSLPROGRAM",
    `float frag() : SV_Target { return ${name}(); }`,
    "ENDHLSL",
    "} Pass {",
    "HLSLPROGRAM",
    "float other() : SV_Target { return 1; }",
    "ENDHLSL",
    "} } }",
  ].join("\n");
  try {
    await writeText(header, "float ExactAutoIncludeDemo() { return 1; }\n");
    await writeText(uri, shader("ExactAutoIncludeD"));
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
    const document = editor.document;
    const getCompletion = async () => {
      const position = at(document, "ExactAutoIncludeD", 0, "ExactAutoIncludeD".length);
      const { items } = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, position);
      return items.find((item) => nameOf(item) === "ExactAutoIncludeDemo") ?? null;
    };
    const completion = await waitFor(getCompletion, (item) => !!item?.additionalTextEdits?.length, "the project offers an include edit");
    assert.equal(completion?.additionalTextEdits?.[0].newText.trim(), include);
    assert.ok(completion?.range instanceof vscode.Range);
    assert.ok(await editor.edit((edit) => {
      edit.replace(completion.range as vscode.Range, "ExactAutoIncludeDemo");
      for (const extra of completion.additionalTextEdits ?? []) edit.replace(extra.range, extra.newText);
    }));
    assert.deepEqual(await definitions(document, at(document, "ExactAutoIncludeDemo()")), [`${header.fsPath}:1`]);
    assert.equal(document.getText().split(include).length, 2);
    assert.ok(document.getText().indexOf(include) < document.getText().indexOf("float frag"));

    const range = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
    assert.ok(await editor.edit((edit) => edit.replace(range, shader("ExactAutoIncludeDemo"))));
    const diagnostics = async () => vscode.languages.getDiagnostics(uri).find((d) => d.code === "HLSL_NOT_INCLUDED");
    const missing = await waitFor(diagnostics, (d) => d !== undefined, "the complete name gets a missing-include diagnostic");
    assert.ok(missing);
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      "vscode.executeCodeActionProvider", uri, missing.range, vscode.CodeActionKind.QuickFix.value);
    const add = actions.find((action) => action.edit);
    assert.ok(add?.edit);
    assert.ok(await vscode.workspace.applyEdit(add.edit));
    await waitFor(diagnostics, (d) => d === undefined, "the quick fix clears the missing-include diagnostic");
    assert.deepEqual(await definitions(document, at(document, "ExactAutoIncludeDemo()")), [`${header.fsPath}:1`]);
  } finally {
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    await Promise.allSettled([header, uri].map((file) => vscode.workspace.fs.delete(file)));
  }
});

test("contextual completion transports path edits and snippets through the packed extension", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "Completion.shader");
  const include = '#include "Features.hlsl"';
  await writeText(uri, [
    'Shader "Test/Completion" { Properties { _Factor ("Factor", Float) = 1 } SubShader { Pass {',
    "    ",
    "HLSLPROGRAM",
    include,
    "float4 frag() : SV_Target { return 0; }",
    "ENDHLSL",
    "} Pass {",
    "    Blend 1 [_Factor] [_Factor],",
    "        [_Factor] One",
    "    Cull Back [_Factor]",
    "} } }",
  ].join("\n"));
  const shader = await vscode.workspace.openTextDocument(uri);
  const completions = async (position: vscode.Position) =>
    (await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, position)).items;
  const files = await completions(at(shader, include, 0, '#include "Fea'.length));
  const header = files.find(({ label }) => label === "Features.hlsl");
  assert.equal(header?.kind, vscode.CompletionItemKind.File);
  assert.ok(header?.range instanceof vscode.Range);
  assert.equal(shader.getText(header.range), "Features.hlsl");
  const pass = await completions(new vscode.Position(1, 4));
  const alpha = pass.find(({ label }) => label === "Blend Alpha");
  assert.ok(alpha?.insertText instanceof vscode.SnippetString);
  assert.equal(alpha.insertText.value, "Blend SrcAlpha OneMinusSrcAlpha");
  const blend = await completions(at(shader, "[_Factor] One", 0, "[_Fa".length));
  const factor = blend.find(({ label }) => label === "_Factor");
  assert.equal(factor?.kind, vscode.CompletionItemKind.Variable);
  assert.ok(factor?.range instanceof vscode.Range);
  assert.equal(shader.getText(factor.range), "_Factor");
  const cull = await completions(at(shader, "Cull Back [_Factor]", 0, "Cull Back [_Fa".length));
  assert.ok(!cull.some(({ label }) => label === "_Factor"));
});

test("ShaderLab diagnostics, hover and folding are available without a compiled Pass", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "RenderState.shader");
  await writeText(uri, ['Shader "Test/State" {', "SubShader {", "    ZWrite Maybe", "    Cull Back", "}", "}"].join("\n"));
  const doc = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(doc);
  const diagnostics = await waitFor(async () => vscode.languages.getDiagnostics(uri),
    (items) => items.some(({ code }) => code === "SL_BAD_VALUE"), "ShaderLab publishes the invalid render state");
  assert.equal(diagnostics.find(({ code }) => code === "SL_BAD_VALUE")?.range.start.line, 2);
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, at(doc, "ZWrite"));
  assert.ok(hovers.some((value) => value.contents.some((entry) => typeof entry === "object" && entry.value.includes("SL-ZWrite.html"))));
  const folds = await vscode.commands.executeCommand<vscode.FoldingRange[]>("vscode.executeFoldingRangeProvider", uri);
  assert.ok(folds.some(({ start, end }) => start === 1 && end === 3));
});

test("rename, function folding and call hierarchy use the active unit in VS Code", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "Editing.hlsl");
  await writeText(uri, [
    "float Scale(float value) { return value; }",
    "float Entry(float input) {",
    "#if 1", "    return Scale(input);", "#endif", "}",
  ].join("\n"));
  const doc = await vscode.workspace.openTextDocument(uri);
  const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit>("vscode.executeDocumentRenameProvider",
    uri, at(doc, "input"), "sourceValue");
  assert.deepEqual(edit.get(uri).map((entry) => [entry.range.start.line, entry.newText]), [[1, "sourceValue"], [3, "sourceValue"]]);
  const folds = await vscode.commands.executeCommand<vscode.FoldingRange[]>("vscode.executeFoldingRangeProvider", uri);
  assert.ok(folds.some(({ start, end }) => start === 1 && end === 4));
  const [root] = await vscode.commands.executeCommand<vscode.CallHierarchyItem[]>("vscode.prepareCallHierarchy", uri, at(doc, "Scale"));
  assert.equal(root.name, "Scale");
  const callers = await vscode.commands.executeCommand<vscode.CallHierarchyIncomingCall[]>("vscode.provideIncomingCalls", root);
  assert.deepEqual(callers.map(({ from, fromRanges }) => [from.name, fromRanges.length]), [["Entry", 1]]);
});

test("unified ray tracing settings switch backend and keep original source positions", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "Unified.urtshader");
  await writeText(uri, [
    "#ifdef UNIFIED_RT_BACKEND_COMPUTE", "uint3 Value() { return uint3(1, 0, 0); }", "#else",
    "uint3 Value() { return DispatchRaysIndex(); }", "#endif", "uint3 Current() { return Value(); }",
  ].join("\n"));
  const doc = await vscode.workspace.openTextDocument(uri);
  const picked = () => definitions(doc, at(doc, "Value();"));
  const matches = (line: number) => (locations: string[]) => locations[0] === uri.fsPath + ":" + line;
  assert.deepEqual(await picked(), [uri.fsPath + ":2"]);
  const settings = vscode.workspace.getConfiguration("unityShader", uri);
  const previous = settings.inspect<string>("unifiedRayTracingBackend")?.workspaceValue;
  try {
    await settings.update("unifiedRayTracingBackend", "hardware", vscode.ConfigurationTarget.Workspace);
    await waitFor(picked, matches(4), "the hardware backend supplies the definition");
  } finally {
    await settings.update("unifiedRayTracingBackend", previous, vscode.ConfigurationTarget.Workspace);
  }
  await waitFor(picked, matches(2), "the compute backend is active again");
});

test("native ray tracing files provide DXR hover and navigation in the installed extension", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "NativeDXR.raytrace");
  await writeText(uri, [
    "#if SHADER_STAGE_RAYTRACING", "uint3 Pixel() { return DispatchRaysIndex(); }",
    '[shader("raygeneration")] void Trace() { uint3 pixel = Pixel(); }', "#endif",
  ].join("\n"));
  const doc = await vscode.workspace.openTextDocument(uri);
  assert.deepEqual(await definitions(doc, at(doc, "Pixel", 1)), [uri.fsPath + ":2"]);
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, at(doc, "DispatchRaysIndex"));
  assert.ok(hovers.some(({ contents }) => contents.some((entry) => typeof entry === "object" && entry.value.includes("uint3 DispatchRaysIndex()"))));
});

test("signature help shows the overloads of the call around the cursor", async () => {
  const { shader } = await openFeatures();
  const help = await vscode.commands.executeCommand<vscode.SignatureHelp>(
    "vscode.executeSignatureHelpProvider", shader.uri, at(shader, "Scale(0.5)", 0, "Scale(".length), "(",
  );
  assert.deepEqual(help.signatures.map((signature) => signature.label).sort(), ["float Scale(float value)", "float3 Scale(float3 value)"]);
  assert.equal(help.signatures[help.activeSignature].label, "float Scale(float value)");
  assert.equal(help.activeParameter, 0);
});

test("inactive code offers hover, completion, signatures and definitions in a cursor profile", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "CursorProfile.shader");
  await writeText(uri, [
    'Shader "Test/CursorProfile" { SubShader { Pass { HLSLPROGRAM',
    "#pragma shader_feature_local _ _NORMALMAP",
    "#if defined(_NORMALMAP)",
    "float DotNormal(float value) { return value; }",
    "float4 frag() : SV_Target { return DotNormal(1); }",
    "#endif",
    "ENDHLSL } } }",
  ].join("\n"));
  const shader = await vscode.workspace.openTextDocument(uri);
  const position = at(shader, "DotNormal(1)");
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, position);
  const markdown = hovers.flatMap((entry) => entry.contents.map((content) => typeof content === "string" ? content : content.value)).join("\n");
  assert.match(markdown, /float DotNormal\(float value\)/);
  assert.match(markdown, /`\+_NORMALMAP`/);
  const completion = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, position);
  assert.ok(completion.items.some((item) => nameOf(item) === "DotNormal"));
  const signature = await vscode.commands.executeCommand<vscode.SignatureHelp>(
    "vscode.executeSignatureHelpProvider", uri, at(shader, "DotNormal(1)", 0, "DotNormal(".length), "(",
  );
  assert.equal(signature.signatures[0].label, "float DotNormal(float value)");
  assert.deepEqual(await definitions(shader, position), [`${uri.fsPath}:4`]);
  const editor = await vscode.window.showTextDocument(shader);
  const status = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
  editor.selection = new vscode.Selection(position, position);
  await waitFor(status, (shown) => !!shown.context?.text.includes("+_NORMALMAP"), "the status bar shows the cursor profile");
  const pragma = at(shader, "#pragma shader_feature_local", 0, "#pragma shader_".length);
  editor.selection = new vscode.Selection(pragma, pragma);
  await waitFor(status, (shown) => !!shown.context && !shown.context.text.includes("+_NORMALMAP"), "the status bar clears the cursor profile");
  const pragmas = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, pragma);
  assert.ok(pragmas.items.some((item) => item.label === "shader_feature_local"));
});

test("the outline nests a shader's declarations in its SubShader and pass, and lists a header's", async () => {
  const { shader, header } = await openFeatures();
  // Each symbol as the path of names from the outline's top, like the breadcrumbs.
  const outline = async (document: vscode.TextDocument) => {
    const paths: string[] = [];
    const walk = (symbols: vscode.DocumentSymbol[], parent: string) => {
      for (const symbol of symbols) {
        const path = parent ? `${parent} › ${symbol.name}` : symbol.name;
        paths.push(path);
        walk(symbol.children, path);
      }
    };
    walk(await vscode.commands.executeCommand<vscode.DocumentSymbol[]>("vscode.executeDocumentSymbolProvider", document.uri), "");
    return paths;
  };
  const shaderPaths = await outline(shader);
  for (const path of [
    "SubShader 0 › ShadowCaster › frag",
    "SubShader 0 › ForwardLit › FEATURE_SCALE",
    "SubShader 0 › ForwardLit › Surface",
    "SubShader 0 › ForwardLit › frag",
  ]) assert.ok(shaderPaths.includes(path), `${path} in ${shaderPaths}`);
  const headerPaths = await outline(header);
  assert.equal(headerPaths.filter((path) => path === "Scale").length, 2, `two Scale in ${headerPaths}`);
});

test("semantic tokens type each name by what it resolves to, in the header's host pass too", async () => {
  const { shader, header } = await openFeatures();
  const tokenAt = async (document: vscode.TextDocument, position: vscode.Position) => {
    const legend = await vscode.commands.executeCommand<vscode.SemanticTokensLegend>("vscode.provideDocumentSemanticTokensLegend", document.uri);
    const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>("vscode.provideDocumentSemanticTokens", document.uri);
    let line = 0;
    let character = 0;
    for (let i = 0; i < tokens.data.length; i += 5) {
      line += tokens.data[i];
      character = tokens.data[i] === 0 ? character + tokens.data[i + 1] : tokens.data[i + 1];
      if (line === position.line && character === position.character) return legend.tokenTypes[tokens.data[i + 3]];
    }
    return undefined;
  };
  assert.equal(await tokenAt(shader, at(shader, "Scale(0.5)")), "function");
  assert.equal(await tokenAt(shader, at(shader, "surface.alpha")), "variable");
  assert.equal(await tokenAt(shader, at(shader, "albedo")), "property");
  assert.equal(await tokenAt(header, at(header, "FEATURE_SCALE")), "macro");
});

test("the analysis state of the active file opens in an untitled editor", async () => {
  await openFeatures();
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresHeader()));
  await vscode.commands.executeCommand("unityShader.showAnalysisState");
  const dump = await waitFor(
    async () => vscode.window.activeTextEditor?.document,
    (document) => document?.isUntitled === true,
    "the analysis state opens",
  );
  const text = dump!.getText();
  assert.match(text, /^File id: Assets\/Shaders\/Features\.hlsl$/m);
  assert.match(text, /^Host: Assets\/Shaders\/Features\.shader, SubShader 0 pass 1$/m);
  assert.match(text, /^ {2}Assets\/Shaders\/Features\.shader: .*Features\.shader$/m);
  await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
});
