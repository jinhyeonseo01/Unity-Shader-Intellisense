import { formatMessage } from "@clerin/shader-engine/text/message";
import type { ViewerLocation, ViewerOutlineItem } from "../types";
import type { languages } from "monaco-editor";
import type { MonacoLike, MonacoModel, RuntimeState } from "./runtime-state-types";
import type { ModelLifecycleController } from "./model-lifecycle-controller";
import { getModelFileId } from "./model-registry";
import { isCurrentFileView } from "./file-view-controller";
import type { StrictNavigationController } from "./strict-navigation-controller";
import { traceRuntime } from "../runtime-trace";
import { HOVER_GO_TO_DEFINITION_COMMAND_ID } from "./constants";
import { getViewerText } from "../i18n";
import { inactiveSpanAt, SEMANTIC_LEGEND, type InactiveSpan } from "@clerin/shader-engine/services/file-view";
import { hoverAt, outlineOf, workspaceCompletions, workspaceSignatureHelp, type CoreHover } from "./index-v6-bridge"; // definition/references: strict-navigation-controller
import { nameDescription } from "./name-descriptions";
import { HOVER_CODE_LANGUAGE, setHoverCodeTypes } from "../language/monaco-languages";

// A source comment shown as markdown: its punctuation literal, its line breaks kept.
function commentMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n");
}

/** The description of a name, then the comment above its declaration as a quote. The description is a sentence or two on what the name is; a comment can be long or only a side note. */
function aboutMarkdown({ description, comment }: { description: string | null; comment: string | null }): string {
  if (!description) return commentMarkdown(comment ?? "");
  return commentMarkdown(description) + (comment ? `\n\n> ${commentMarkdown(comment).replace(/\n/g, "\n> ")}` : "");
}

function toMonacoRange(
  monaco: MonacoLike,
  range: { start: { line: number; col: number }; end: { line: number; col: number } },
) {
  return new monaco.Range(range.start.line, range.start.col, range.end.line, range.end.col);
}

export function createMonacoProviderRegistry(
  state: RuntimeState,
  deps: {
    modelLifecycle: Pick<ModelLifecycleController, "ensureModel">;
    strictNavigation: Pick<StrictNavigationController, "resolveDefinitionLocationsAtPosition" | "resolveReferenceLocationsAtPosition">;
    fileViews: { semanticTokensFor: (fileId: string) => Promise<Uint32Array> };
  },
) {
  async function resolveMonacoLocations(locations: ViewerLocation[]) {
    const resolved: languages.Location[] = [];
    for (const item of locations) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const targetModel = await deps.modelLifecycle.ensureModel(item.fileId);
        resolved.push({
          uri: targetModel.uri,
          range: toMonacoRange(state.monaco, item.range),
        });
      } catch (error) {
        console.warn("[shader-ide] skipped unresolved navigation target", { fileId: item.fileId, error });
      }
    }
    return resolved;
  }

  function tryGetModelFileId(model: MonacoModel): string | null {
    try {
      return getModelFileId(state, model);
    } catch {
      return null;
    }
  }

  async function registerProviders(): Promise<void> {
    traceRuntime("monaco", "register-providers-start");
    const languageIds = ["hlsl", "shaderlab"];
    for (const languageId of languageIds) {
      state.monaco.languages.registerDefinitionProvider(languageId, {
        provideDefinition: async (model, position) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) return [];
          const locations = await deps.strictNavigation.resolveDefinitionLocationsAtPosition(model, fileId, position, {
            source: "provider-definition",
          });
          return resolveMonacoLocations(locations);
        },
      });

      state.monaco.languages.registerReferenceProvider(languageId, {
        provideReferences: async (model, position) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) return [];
          const locations = await deps.strictNavigation.resolveReferenceLocationsAtPosition(model, fileId, position);
          return resolveMonacoLocations(locations);
        },
      });

      const droppedArgText = (span: InactiveSpan): string => {
        const text = (key: Parameters<typeof getViewerText>[1], params?: Record<string, string>) => getViewerText(state.locale, key, params);
        const parts = [span.definition
          ? text("hover.droppedArg", { macro: span.macro, location: `${span.definition.fileId}:${span.definition.line}` })
          : text("hover.droppedArgPlain", { macro: span.macro })];
        if (span.emptyBody) parts.push(text("hover.droppedArgEmpty"));
        if (span.otherLines.length > 0) parts.push(text("hover.droppedArgOthers", { lines: span.otherLines.join(", ") }));
        return parts.join(" ");
      };

      // Hover verbosity per shown hover: 1 lists every overload of a function.
      const hoverLevels = new WeakMap<languages.Hover, number>();
      state.monaco.languages.registerHoverProvider(languageId, {
        provideHover: async (model, position, _token, context) => {
          const request = context?.verbosityRequest;
          const level = request ? Math.max(0, Math.min(1, (hoverLevels.get(request.previousHover) ?? 0) + request.verbosityDelta)) : 0;
          const fileId = tryGetModelFileId(model);
          if (!fileId) return null;
          const indexedHover = await hoverAt(fileId, String(model?.getValue?.() ?? ""), position.lineNumber, position.column);
          const said = indexedHover && await nameDescription(indexedHover, indexedHover.location?.fileId ?? null, state.locale);
          // An argument that does not survive the macro's expansion in the current
          // view's profile, with the definition in effect.
          const applied = state.fileViewByFileId.get(fileId);
          const span = applied && isCurrentFileView(state, fileId, applied)
            ? inactiveSpanAt(applied.view, position.lineNumber, position.column)
            : null;
          const droppedNote = span ? [{ value: `*${droppedArgText(span)}*` }] : [];
          if (indexedHover) {
            const defined = indexedHover.location ? `${indexedHover.location.fileId}:${indexedHover.location.line}` : "";
            const overloads = indexedHover.overloads ?? [];
            const many = overloads.length > 1;
            const activation = indexedHover.activation ?? [];
            // The title and the overloads in the hover code language, which colors the analyzer's type spans as types.
            setHoverCodeTypes([indexedHover, ...overloads].map((l) => ({ text: l.title, types: l.titleTypes })));
            const code = (lines: Array<Pick<CoreHover, "title">>) => ({ value: `\`\`\`${HOVER_CODE_LANGUAGE}\n${lines.map((l) => l.title).join("\n")}\n\`\`\`` });
            const hover: languages.Hover = {
              contents: [
                ...(activation.length ? [{ value: activation.map((each) => `\`${each}\``).join(" ") }] : []),
                code([indexedHover]),
                ...(indexedHover.linked ? [code([{ title: indexedHover.linked }])] : []),
                ...(said?.description || said?.comment ? [{ value: aboutMarkdown(said) }] : []),
                ...(indexedHover.page ? [{ value: `[Microsoft HLSL](${indexedHover.page})` }] : []),
                ...(indexedHover.kind === "condition" ? [] : [indexedHover.location && !activation.length
                  ? {
                    value: `${indexedHover.kind} · [\`${defined}\`](command:${HOVER_GO_TO_DEFINITION_COMMAND_ID}?${encodeURIComponent(JSON.stringify([position.lineNumber, position.column]))})`,
                    isTrusted: { enabledCommands: [HOVER_GO_TO_DEFINITION_COMMAND_ID] },
                  }
                  : { value: defined ? `${indexedHover.kind} · \`${defined}\`` : indexedHover.kind }]),
                ...(many ? [{ value: `*${getViewerText(state.locale, "hover.overloads", { count: String(overloads.length) })}*` }] : []),
                ...(many && level > 0 ? [code(overloads)] : []),
                ...(indexedHover.off ? [{ value: `*${getViewerText(state.locale, "hover.macroOff")}*` }] : []),
                ...(indexedHover.unexpanded ? [{ value: `*${getViewerText(state.locale, "hover.unexpandedBody")}*` }] : []),
                ...droppedNote,
              ],
              canIncreaseVerbosity: many && level === 0,
              canDecreaseVerbosity: level > 0,
            };
            hoverLevels.set(hover, level);
            return hover;
          }
          return droppedNote.length > 0 ? { contents: droppedNote } : null;
        },
      });

      state.monaco.languages.registerCompletionItemProvider(languageId, {
        triggerCharacters: [".", ":", "[", "#", "_", '"', "<", "/"],
        provideCompletionItems: async (model, position, context, token) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) return { suggestions: [] };
          const version = model.getVersionId();
          const workspaceRevision = state.virtualWorkspace.sourceRevision;
          const core = await workspaceCompletions(fileId, model.getValue(), position.lineNumber, position.column, context.triggerCharacter);
          if (core?.length && !token.isCancellationRequested && !model.isDisposed() && model.getVersionId() === version
            && workspaceRevision === state.virtualWorkspace.sourceRevision) {
            const word = model.getWordUntilPosition(position);
            const range = new state.monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
            const K = state.monaco.languages.CompletionItemKind;
            const kindOf: Record<string, number> = { function: K.Function, method: K.Method, field: K.Field, variable: K.Variable,
              parameter: K.Variable, struct: K.Struct, typedef: K.TypeParameter, cbuffer: K.Module, macro: K.Constant,
              type: K.Class, keyword: K.Keyword, value: K.Value, file: K.File, folder: K.Folder, snippet: K.Snippet };
            return { suggestions: core.map((c) => ({
              label: c.label, kind: kindOf[c.kind] ?? K.Text, detail: c.detail, sortText: c.sortText,
              insertText: c.edit?.text ?? c.label,
              ...(c.snippet ? { insertTextRules: state.monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet } : {}),
              range: c.edit ? new state.monaco.Range(position.lineNumber, c.edit.startCol, position.lineNumber, c.edit.endCol) : range,
            })) };
          }
          return { suggestions: [] };
        },
      });

      state.monaco.languages.registerSignatureHelpProvider(languageId, {
        signatureHelpTriggerCharacters: ["(", ","],
        signatureHelpRetriggerCharacters: [","],
        provideSignatureHelp: async (model, position) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) return null;
          // Workspace files: overloads of the enclosing call from the new core.
          const core = await workspaceSignatureHelp(fileId, String(model?.getValue?.() ?? ""), position.lineNumber, position.column);
          if (core) {
            const about = await Promise.all(core.signatures.map((sig) => nameDescription(sig, sig.fileId, state.locale)));
            return {
              value: {
                signatures: core.signatures.map((sig, index) => ({
                  label: sig.label,
                  parameters: sig.parameters.map((p) => ({ label: p })),
                  // What it is, as the hover says it; where a macro is defined, and one that the
                  // profile skips says so; a builtin says how to read `T`/`floatN`.
                  documentation: {
                    value: [
                      aboutMarkdown(about[index]),
                      ...(sig.source ? [`\`${sig.source.fileId}:${sig.source.line}\``] : []),
                      ...(sig.source && !sig.source.inEffect ? [getViewerText(state.locale, "signature.notInEffect")] : []),
                      ...(sig.builtin
                        ? [sig.builtin.object
                          ? getViewerText(state.locale, "signature.method", { type: sig.builtin.object })
                          : getViewerText(state.locale, "signature.intrinsic")]
                        : []),
                    ].filter(Boolean).join("\n\n"),
                  },
                })),
                activeSignature: core.activeSignature,
                activeParameter: core.activeParameter,
              },
              dispose: () => {},
            };
          }
          return null;
        },
      });

      state.monaco.languages.registerDocumentSymbolProvider(languageId, {
        provideDocumentSymbols: async (model) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) return [];
          // The file's profile, from its one source (Index v6 or the worker).
          const core = await outlineOf(fileId, String(model?.getValue?.() ?? ""));
          const symbols = core ?? [];
          return symbols.map((item: ViewerOutlineItem) => ({
            name: item.name,
            detail: item.kind,
            kind:
              item.kind === "function"
                ? state.monaco.languages.SymbolKind.Function
                : item.kind === "struct"
                  ? state.monaco.languages.SymbolKind.Struct
                  : item.kind === "field"
                    ? state.monaco.languages.SymbolKind.Field
                    : item.kind === "parameter"
                      ? state.monaco.languages.SymbolKind.Variable
                      : item.kind === "variable"
                        ? state.monaco.languages.SymbolKind.Variable
                        : item.kind === "macro" || item.kind === "pragma"
                          ? state.monaco.languages.SymbolKind.Constant
                          : state.monaco.languages.SymbolKind.Namespace,
            range: toMonacoRange(state.monaco, item.range),
            selectionRange: toMonacoRange(state.monaco, item.range),
            tags: [],
            children: [],
          }));
        },
      });

      // Quick fixes of the shown markers: the edits their diagnostics carry,
      // while the file's view is the one for the model's current text.
      state.monaco.languages.registerCodeActionProvider(languageId, {
        provideCodeActions: (model, _range, context) => {
          const fileId = tryGetModelFileId(model);
          const applied = fileId ? state.fileViewByFileId.get(fileId) : undefined;
          if (!fileId || !applied || !isCurrentFileView(state, fileId, applied)) return { actions: [], dispose: () => {} };
          const actions = context.markers.flatMap((marker) => {
            const d = applied.diagnostics.find((x) => x.code === marker.code && x.line === marker.startLineNumber && x.col === marker.startColumn
              && x.endLine === marker.endLineNumber && x.endCol === marker.endColumn);
            return (d?.fixes ?? []).map((fix, i): languages.CodeAction => ({
              title: formatMessage(fix.title),
              kind: "quickfix",
              diagnostics: [marker],
              isPreferred: i === 0,
              edit: {
                edits: fix.edits.map((e) => ({
                  resource: model.uri,
                  versionId: model.getVersionId(),
                  textEdit: { range: new state.monaco.Range(e.line, e.col, e.endLine, e.endCol), text: e.text },
                })),
              },
            }));
          });
          return { actions, dispose: () => {} };
        },
      });

      state.monaco.languages.registerDocumentSemanticTokensProvider(languageId, {
        getLegend: () => ({
          tokenTypes: [...SEMANTIC_LEGEND.tokenTypes],
          tokenModifiers: [...SEMANTIC_LEGEND.tokenModifiers],
        }),
        onDidChange: state.semanticTokensDidChange.event,
        provideDocumentSemanticTokens: async (model) => {
          const fileId = tryGetModelFileId(model);
          if (!fileId) {
            return { data: new Uint32Array() };
          }
          // The file's current view; the controller applies its dimming too.
          return { data: await deps.fileViews.semanticTokensFor(fileId) };
        },
        releaseDocumentSemanticTokens: () => {},
      });
    }
    traceRuntime("monaco", "register-providers-complete", {
      languageCount: languageIds.length,
    });
  }

  return {
    registerProviders,
  };
}
