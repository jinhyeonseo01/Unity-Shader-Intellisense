// What the user has the Unity editor do. It answers once it is done with what
// it is doing, so the user sees that it is waited for and can take it back.
import { CancellationTokenSource, l10n, ProgressLocation, window } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  COMPARE_PREPROCESSED_REQUEST, COMPILE_VARIANT_REQUEST, SELECT_IN_UNITY_REQUEST,
  type CompileVariantParams, type PreprocessedComparison, type PreprocessedParams, type SelectInUnityParams, type UnityRefusal,
} from "@clerin/shader-language-server/protocol";

// Unity answers in a tenth of a second when it is not busy.
const PATIENCE_MS = 1000;

/** Undefined when the user took it back. */
async function askUnity<Answer>(client: LanguageClient, request: string, params: unknown): Promise<Answer | undefined> {
  const cancel = new CancellationTokenSource();
  let answered = false;
  const answer = client.sendRequest<Answer>(request, params, cancel.token).finally(() => {
    answered = true;
  });
  const timer = setTimeout(() => {
    if (!answered) void window.withProgress({ location: ProgressLocation.Notification, title: l10n.t("Waiting for Unity…"), cancellable: true }, (_progress, token) => {
      token.onCancellationRequested(() => cancel.cancel());
      return answer.then(() => undefined, () => undefined);
    });
  }, PATIENCE_MS);
  try {
    const given = await answer;
    return cancel.token.isCancellationRequested ? undefined : given;
  } catch (error) {
    if (cancel.token.isCancellationRequested) return undefined;
    throw error;
  } finally {
    clearTimeout(timer);
    cancel.dispose();
  }
}

function refusalText(refusal: UnityRefusal): string {
  switch (refusal) {
    case "closed": return l10n.t("Not connected to Unity");
    case "missing": return l10n.t("Unity does not have this file yet. Go back to Unity and try again.");
    case "unknown": return l10n.t("The package in Unity has another version than this extension");
    case "unread": return l10n.t("Unity has not read the last changes yet. Go back to Unity and try again.");
    case "unsaved": return l10n.t("There are unsaved changes, which Unity cannot read. Save the files and try again.");
    case "pass": return l10n.t("Unity has other passes for this shader than its file");
    case "platform": return l10n.t("This Unity editor cannot compile for the platform the shader is shown for");
    default: return refusal;
  }
}

function tellRefusal(refusal: UnityRefusal | null | undefined): void {
  if (refusal) void window.showWarningMessage(refusalText(refusal));
}

export async function selectInUnity(client: LanguageClient, material: SelectInUnityParams): Promise<void> {
  tellRefusal(await askUnity<UnityRefusal | null>(client, SELECT_IN_UNITY_REQUEST, material));
}

export async function compileInUnity(client: LanguageClient, variant: CompileVariantParams): Promise<void> {
  tellRefusal(await askUnity<UnityRefusal | null>(client, COMPILE_VARIANT_REQUEST, variant));
}

/** Null when there is nothing to compare, which the user was told. */
export async function preprocessedInUnity(client: LanguageClient, place: PreprocessedParams): Promise<Exclude<PreprocessedComparison, { refusal: unknown }> | null> {
  const found = await askUnity<PreprocessedComparison | null>(client, COMPARE_PREPROCESSED_REQUEST, place);
  if (found === undefined) return null;
  if (found === null) void window.showInformationMessage(l10n.t("Only a pass of a .shader file can be compared with Unity."));
  else if ("refusal" in found) tellRefusal(found.refusal);
  else if (!found.unity) void window.showInformationMessage(l10n.t("Unity does not give its preprocessed output for this platform."));
  else return found;
  return null;
}
