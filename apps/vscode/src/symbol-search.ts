// The questions about the symbols of a project, for the explorer and the
// quick search. A newer question of the same asker ends the one before.
import { CancellationTokenSource, type Disposable } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { SYMBOL_REQUEST, SYMBOL_SEARCH_REQUEST, type SymbolDetail, type SymbolParams, type SymbolSearch, type SymbolSearchParams } from "@clerin/shader-language-server/protocol";

export class SymbolQuestions implements Disposable {
  private readonly client: LanguageClient;
  private readonly asking = new Map<string, CancellationTokenSource>();

  constructor(client: LanguageClient) {
    this.client = client;
  }

  /** Undefined for a question that was replaced or interrupted. */
  search(params: SymbolSearchParams): Promise<SymbolSearch | null | undefined> {
    return this.ask(SYMBOL_SEARCH_REQUEST, params);
  }

  detail(params: SymbolParams): Promise<SymbolDetail | null | undefined> {
    return this.ask(SYMBOL_REQUEST, params);
  }

  dispose(): void {
    for (const source of this.asking.values()) source.cancel();
    this.asking.clear();
  }

  private async ask<Answer>(request: string, params: object): Promise<Answer | undefined> {
    this.asking.get(request)?.cancel();
    const source = new CancellationTokenSource();
    this.asking.set(request, source);
    try {
      const answer = await this.client.sendRequest<Answer>(request, params, source.token);
      return this.asking.get(request) === source ? answer : undefined;
    } catch {
      return undefined;
    } finally {
      if (this.asking.get(request) === source) this.asking.delete(request);
      source.dispose();
    }
  }
}
