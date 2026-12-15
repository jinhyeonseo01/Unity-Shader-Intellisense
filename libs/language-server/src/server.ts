// The language server's entry point. VS Code (apps/vscode) starts it as a Node
// process; another editor can start it the same way and pick the transport on
// the command line (--stdio, --node-ipc or --socket).
import { createConnection, ProposedFeatures, TextDocuments, TextDocumentSyncKind } from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { SERVER_STATUS_REQUEST, type ServerStatus } from "./protocol";

const connection = createConnection(ProposedFeatures.all);
// The open documents, kept equal to the editor's buffers by incremental edits.
const documents = new TextDocuments(TextDocument);

connection.onInitialize((params) => {
  const client = params.clientInfo ? `${params.clientInfo.name} ${params.clientInfo.version ?? ""}`.trim() : "an LSP client";
  connection.console.info(`Started for ${client} on Node ${process.version}.`);
  return { capabilities: { textDocumentSync: TextDocumentSyncKind.Incremental } };
});

connection.onRequest(SERVER_STATUS_REQUEST, (): ServerStatus => ({
  documents: documents.all().map((document) => ({ uri: document.uri, version: document.version })),
}));

documents.listen(connection);
connection.listen();
