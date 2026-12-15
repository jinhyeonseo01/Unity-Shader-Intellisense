import { FileText } from "lucide";
import type { ViewerHelpSection } from "../docs/help-doc-types";
import { createLucideIcon, type IconNode } from "../../shared/ui/lucide-icon";

export type RenderDocsSitemapOptions = {
  sections: ViewerHelpSection[];
  query: string;
  activeDocId: string | null;
  listEl: HTMLElement;
  emptyEl: HTMLElement;
  onSelect: (docId: string) => void;
};

function normalize(text: string): string {
  return String(text || "").trim().toLowerCase();
}

/**
 * Documents sidebar: one compact row per doc under small section headings,
 * like the file tree (R8). The summary is the row tooltip and also matches the
 * search; an untranslated doc carries a small "EN" tag.
 */
export function renderDocsSitemap(options: RenderDocsSitemapOptions): void {
  const q = normalize(options.query);
  options.listEl.innerHTML = "";

  let renderedCount = 0;
  for (const section of options.sections) {
    const docs = section.docs.filter((doc) => {
      if (!q) return true;
      return normalize(doc.title).includes(q) || normalize(doc.summary).includes(q) || normalize(doc.docId).includes(q);
    });
    if (docs.length === 0) continue;

    const sectionWrap = document.createElement("section");
    sectionWrap.className = "shader-ide-docs-group";

    const heading = document.createElement("h3");
    heading.className = "shader-ide-docs-group-title";
    heading.textContent = section.label;
    sectionWrap.appendChild(heading);

    const list = document.createElement("div");
    list.className = "shader-ide-docs-group-list";
    for (const doc of docs) {
      const active = doc.docId === options.activeDocId;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `shader-ide-item shader-ide-docs-item${active ? " is-active" : ""}`;
      button.title = doc.summary || doc.title;
      button.setAttribute("data-ide-doc-id", doc.docId);
      if (active) button.setAttribute("aria-current", "page");

      button.appendChild(createLucideIcon(FileText as IconNode, "shader-ide-docs-item-icon"));

      const title = document.createElement("span");
      title.className = "shader-ide-docs-item-title";
      title.textContent = doc.title;
      button.appendChild(title);

      if (doc.fallbackLocale) {
        const tag = document.createElement("span");
        tag.className = "shader-ide-docs-item-tag";
        tag.textContent = doc.fallbackLocale.toUpperCase();
        button.appendChild(tag);
      }

      button.addEventListener("click", () => {
        options.onSelect(doc.docId);
      });
      list.appendChild(button);
      renderedCount += 1;
    }
    sectionWrap.appendChild(list);
    options.listEl.appendChild(sectionWrap);
  }

  options.emptyEl.hidden = renderedCount > 0;
}
