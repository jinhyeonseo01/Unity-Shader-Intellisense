// The shader Unity makes of a Shader Graph as a read-only document. The server
// has its text, and analyzes the document as it does a file.
import * as path from "node:path";
import { EventEmitter, Uri, workspace, type Disposable, type Memento } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  GRAPH_SCHEME, GRAPH_SHADER_NOTIFICATION, GRAPH_SHADER_REQUEST, PROJECTS_REQUEST, type GraphShaderParams, type UnityConnection, type UnityProject,
} from "@clerin/shader-language-server/protocol";
import { askAgain } from "./ask-again";
import { openFile } from "./open-file";

const OPENED = "graphShaders.opened";

export const isGraph = (file: string) => /\.shadergraph$/i.test(file);
/** The document of a graph's shader. */
export const graphDocument = (graph: Uri) => graph.with({ scheme: GRAPH_SCHEME, path: `${graph.path}.shader` });

export class GraphShaders implements Disposable {
  private readonly client: LanguageClient;
  private readonly memory: Memento;
  private readonly changed = new EventEmitter<Uri>();
  private readonly subscriptions: Disposable[];

  constructor(client: LanguageClient, memory: Memento) {
    this.client = client;
    this.memory = memory;
    this.subscriptions = [
      this.changed,
      workspace.registerTextDocumentContentProvider(GRAPH_SCHEME, {
        onDidChange: this.changed.event,
        provideTextDocumentContent: (uri) => client.sendRequest<string | null>(GRAPH_SHADER_REQUEST, { uri: uri.toString() } satisfies GraphShaderParams),
      }),
      client.onNotification(GRAPH_SHADER_NOTIFICATION, ({ uri }: GraphShaderParams) => this.changed.fire(Uri.parse(uri))),
    ];
  }

  /** Unity tells of each graph opened there, and again when a window starts. */
  connected({ projectRoot, opened }: UnityConnection): void {
    if (!opened || !isGraph(opened.asset) || opened.time <= this.memory.get(OPENED, 0)) return;
    void this.memory.update(OPENED, opened.time);
    void this.open(projectRoot, opened.asset);
  }

  private async open(projectRoot: string, asset: string): Promise<void> {
    const project = (await askAgain<UnityProject[]>(this.client, PROJECTS_REQUEST, undefined)).find(({ root }) => root === projectRoot);
    const holder = project?.packages?.find(({ name }) => asset.startsWith(`Packages/${name}/`));
    const file = !holder ? path.join(projectRoot, asset) : holder.path && path.join(holder.path, asset.slice(`Packages/${holder.name}/`.length));
    if (file) await openFile(graphDocument(Uri.file(file)));
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }
}
