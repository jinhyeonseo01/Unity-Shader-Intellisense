// Questions of a command the user ran. The server gives one up when a file or
// a preview changes before its answer. VS Code asks its own again; a command
// has to do that itself, or it would end in an error.
import { LSPErrorCodes, type LanguageClient } from "vscode-languageclient/node";

export async function askAgain<Answer>(client: LanguageClient, request: string, params: unknown): Promise<Answer> {
  for (;;) {
    try {
      return await client.sendRequest<Answer>(request, params);
    } catch (error) {
      if ((error as { code?: number }).code !== LSPErrorCodes.ContentModified) throw error;
    }
  }
}
