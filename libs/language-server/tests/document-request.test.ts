import assert from "node:assert/strict";
import { test } from "node:test";
import { CancellationToken, CancellationTokenSource, LSPErrorCodes } from "vscode-languageserver/node";
import { answerDocumentRequest } from "../src/document-request";

test("cancelling one request leaves a shared analysis available to another", async () => {
  let finish!: (value: string) => void;
  const shared = new Promise<string>((resolve) => { finish = resolve; });
  const source = new CancellationTokenSource();
  const cancelled = answerDocumentRequest(source.token, () => true, () => shared);
  const other = answerDocumentRequest(CancellationToken.None, () => true, () => shared);
  source.cancel();
  await assert.rejects(cancelled, { code: LSPErrorCodes.RequestCancelled });
  finish("ready");
  assert.equal(await other, "ready");
});

test("a request finishing after an edit is rejected as stale", async () => {
  let current = true;
  const answer = answerDocumentRequest(CancellationToken.None, () => current, async () => {
    await Promise.resolve();
    return "old";
  });
  current = false;
  await assert.rejects(answer, { code: LSPErrorCodes.ContentModified });
});
