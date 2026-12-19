import { LSPErrorCodes, ResponseError, type CancellationToken } from "vscode-languageserver/node";

/** Stop waiting for this request without cancelling analyses shared by other requests. */
export async function answerDocumentRequest<R>(
  token: CancellationToken,
  current: () => boolean,
  answer: (canContinue: () => boolean) => Promise<R>,
): Promise<R> {
  const cancelled = () => new ResponseError(LSPErrorCodes.RequestCancelled, "The request was cancelled.");
  const canContinue = () => !token.isCancellationRequested && current();
  if (token.isCancellationRequested) throw cancelled();
  if (!current()) throw new ResponseError(LSPErrorCodes.ContentModified, "The document or its analysis context changed.");
  let interrupt!: (error: ResponseError) => void;
  const interrupted = new Promise<never>((_, reject) => { interrupt = reject; });
  const subscription = token.onCancellationRequested(() => interrupt(cancelled()));
  try {
    const result = await Promise.race([interrupted, answer(canContinue)]);
    if (token.isCancellationRequested) throw cancelled();
    if (!current()) throw new ResponseError(LSPErrorCodes.ContentModified, "The document or its analysis context changed.");
    return result;
  } finally {
    subscription.dispose();
  }
}
