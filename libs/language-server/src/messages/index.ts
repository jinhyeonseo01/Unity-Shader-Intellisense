// What the server tells a person, in the language of the editor. Texts that
// have no table are English; Unity's own messages and names stay as they are.
import { formatMessage, type Message, type MessageKey } from "@clerin/shader-engine/text/message";
import { KO } from "./ko";
import { ZH_CN } from "./zh-cn";

let table: Record<MessageKey, string> | undefined;

/** `locale`: the editor's, such as `ko` or `zh-cn`. */
export function setLanguage(locale: string | undefined): void {
  const [language, ...rest] = (locale ?? "").toLowerCase().split(/[-_]/);
  // Traditional Chinese is another writing, which has no table.
  const simplified = language === "zh" && !rest.some((part) => ["tw", "hk", "mo", "hant"].includes(part));
  table = language === "ko" ? KO : simplified ? ZH_CN : undefined;
}

export const messageText = (message: Message): string => formatMessage(message, table);
