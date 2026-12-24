// What the server tells a person, in the language of the editor. Texts that
// have no table are English; Unity's own messages and names stay as they are.
import { formatMessage, type Message, type MessageKey } from "@clerin/shader-engine/text/message";
import { KO } from "./ko";
import { ZH_CN } from "./zh-cn";

const TABLES: Record<string, Record<MessageKey, string>> = { ko: KO, "zh-cn": ZH_CN };
let language = "en";

/** `locale`: the editor's, such as `ko` or `zh-cn`. */
export function setLanguage(locale: string | undefined): void {
  const [main, ...rest] = (locale ?? "").toLowerCase().split(/[-_]/);
  // Traditional Chinese is another writing, with texts of its own.
  const traditional = rest.some((part) => ["tw", "hk", "mo", "hant"].includes(part));
  language = main === "zh" ? (traditional ? "zh-tw" : "zh-cn") : main || "en";
}

/** The language of what a person reads: `ko`, `zh-cn`, or `en` when the editor told none. */
export const currentLanguage = (): string => language;

export const messageText = (message: Message): string => formatMessage(message, TABLES[language]);
