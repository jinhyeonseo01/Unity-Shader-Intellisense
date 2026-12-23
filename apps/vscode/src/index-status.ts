import { l10n } from "vscode";
import type { IndexStatus } from "@clerin/shader-language-server/protocol";

export function indexLabel({ state, done, total }: IndexStatus): string {
  switch (state) {
    case "indexing": return total === null ? l10n.t("Indexing shaders") : l10n.t("Indexing shaders {0}/{1}", done, total);
    case "recovering": return total === null ? l10n.t("Recovering shader index") : l10n.t("Recovering shader index {0}/{1}", done, total);
    case "ready": return l10n.t("Shader index ready");
    case "failed": return l10n.t("Shader indexing failed");
    case "off": return l10n.t("Shader index off");
  }
}

const busy = ({ state }: IndexStatus) => state === "indexing" || state === "recovering";

/** A shader scopes the item to its project. Other editors keep workspace progress visible. */
export function indexDisplay(statuses: Iterable<IndexStatus>, root?: string) {
  const visible = [...statuses].filter((item) => item.state !== "off" && (!root || item.projectRoot === root));
  if (!visible.length) return null;
  const running = visible.filter(busy).length;
  const failed = visible.find((item) => item.state === "failed");
  const icon = running ? (failed ? "$(warning) $(sync~spin)" : "$(sync~spin)") : failed ? "$(warning)" : "$(check)";
  const summary = running && visible.length > 1
    ? l10n.t("Indexing shaders in {0}/{1} projects", running, visible.length)
    : indexLabel(failed ?? visible[0]);
  const tooltip = visible.map((item) => {
    const count = !busy(item) && item.total !== null ? ` ${item.done}/${item.total}` : "";
    return `${item.projectRoot} — ${indexLabel(item)}${count}`;
  }).join("\n");
  return { text: `${icon} ${summary}`, tooltip, single: visible.length === 1 ? visible[0] : null };
}
