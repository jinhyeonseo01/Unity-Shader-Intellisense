// Starts the language server (libs/language-server, bundled as dist/server.js)
// for the shader files VS Code opens, and connects the editor to it. The
// client's output channel, named after it, shows what the server logs.
import * as path from "node:path";
import { commands, type ExtensionContext } from "vscode";
import { LanguageClient, TransportKind, type LanguageClientOptions, type ServerOptions } from "vscode-languageclient/node";
import {
  DOCUMENT_ANALYSIS_REQUEST,
  PROJECTS_REQUEST,
  SERVER_STATUS_REQUEST,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type ServerStatus,
  type UnityProject,
} from "@clerin/shader-language-server/protocol";

let client: LanguageClient | undefined;

export async function activate(context: ExtensionContext): Promise<void> {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions: ServerOptions = { module: serverModule, transport: TransportKind.ipc };
  const clientOptions: LanguageClientOptions = {
    // Shader files on disk, in the languages VS Code itself gives them: `hlsl`
    // (.hlsl, .hlsli, .cginc, .compute) and `shaderlab` (.shader).
    documentSelector: [
      { scheme: "file", language: "hlsl" },
      { scheme: "file", language: "shaderlab" },
    ],
  };
  const languageClient = new LanguageClient("unityShader", "Shader IntelliSense for Unity", serverOptions, clientOptions);
  client = languageClient;
  // Not in the command palette: the e2e tests ask through these what the server holds.
  context.subscriptions.push(
    commands.registerCommand("unityShader.serverStatus", () => languageClient.sendRequest<ServerStatus>(SERVER_STATUS_REQUEST)),
    commands.registerCommand("unityShader.projects", () => languageClient.sendRequest<UnityProject[]>(PROJECTS_REQUEST)),
    commands.registerCommand("unityShader.documentAnalysis", (uri: string) =>
      languageClient.sendRequest<DocumentAnalysis>(DOCUMENT_ANALYSIS_REQUEST, { uri } satisfies DocumentAnalysisParams),
    ),
  );
  await languageClient.start();
}

export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
