// Messages of this server beyond LSP. Only names and types: the VS Code client
// imports this module too, and must not bundle the server's code with it.

/** Request: the open documents the server holds, each with the version it last received. */
export const SERVER_STATUS_REQUEST = "unityShader/serverStatus";

export type ServerStatus = { documents: { uri: string; version: number }[] };
