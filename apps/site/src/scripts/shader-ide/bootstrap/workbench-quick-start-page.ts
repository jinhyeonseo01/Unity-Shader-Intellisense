// The page the Quick Start tab shows in place of the editor: the files to begin with, by topic.
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { packageLabelOf } from "../../../lib/source-list-format.mjs";
import type { ViewerTextKey } from "../i18n-types";
import type { OpenFileFn, TextFn } from "./controller-types";
import { isQuickStartTabId } from "./quick-start";
import type { RuntimeState } from "./runtime-state-types";

export type QuickStartPageDeps = {
  text: TextFn;
  openFile: OpenFileFn;
};

export type QuickStartPageController = {
  /** Shows the page or the editor, as the active tab asks. */
  render: () => void;
};

export function createQuickStartPageController(state: RuntimeState, deps: QuickStartPageDeps): QuickStartPageController {
  function quickStartRow(fileId: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "shader-ide-quick-start-row";
    button.title = fileId;
    const slash = fileId.lastIndexOf("/");
    const name = fileId.slice(slash + 1);
    const dot = name.lastIndexOf(".");
    const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
    const badge = document.createElement("span");
    badge.className = `shader-ide-quick-start-ext is-${ext}`;
    badge.textContent = ext;
    badge.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "shader-ide-quick-start-name";
    label.textContent = name;
    const folder = document.createElement("span");
    folder.className = "shader-ide-quick-start-folder";
    // "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl" -> "URP · ShaderLibrary"
    const folderPath = fileId.slice(fileIdRoot(fileId).length + 1, Math.max(0, slash));
    folder.textContent = folderPath ? `${packageLabelOf(fileId)} · ${folderPath}` : packageLabelOf(fileId);
    button.append(badge, label, folder);
    button.addEventListener("click", () => {
      void deps.openFile(state, fileId);
    });
    return button;
  }

  function render(): void {
    const showQuickStart = state.workbenchState.activePageId === "code" && isQuickStartTabId(state.workbenchState.activeTabFileId);
    state.layout.quickStartEl.hidden = !showQuickStart;
    state.layout.editorEl.hidden = showQuickStart;
    if (!showQuickStart) {
      window.requestAnimationFrame(() => {
        state.editor.layout();
      });
      return;
    }

    const container = state.layout.quickStartEl;
    container.innerHTML = "";
    const page = document.createElement("div");
    page.className = "shader-ide-quick-start-page";

    const header = document.createElement("header");
    header.className = "shader-ide-quick-start-header";
    const heading = document.createElement("h2");
    heading.className = "shader-ide-quick-start-title";
    heading.textContent = deps.text(state, "quickstart.heading");
    const description = document.createElement("p");
    description.className = "shader-ide-quick-start-description";
    description.textContent = deps.text(state, "quickstart.description");
    header.append(heading, description);
    page.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "shader-ide-quick-start-grid";
    for (const group of state.quickStartGroups) {
      const fileIds = group.fileIds.filter((fileId) => state.documentState.filesById.has(fileId));
      if (fileIds.length === 0) continue;
      const section = document.createElement("section");
      section.className = `shader-ide-quick-start-topic is-${group.kind}`;
      const title = document.createElement("h3");
      title.className = "shader-ide-quick-start-topic-title";
      title.textContent = deps.text(state, `quickstart.topic.${group.kind}.title` as ViewerTextKey);
      const note = document.createElement("p");
      note.className = "shader-ide-quick-start-topic-note";
      note.textContent = deps.text(state, `quickstart.topic.${group.kind}.note` as ViewerTextKey);
      const list = document.createElement("div");
      list.className = "shader-ide-quick-start-rows";
      for (const fileId of fileIds) list.appendChild(quickStartRow(fileId));
      section.append(title, note, list);
      grid.appendChild(section);
    }

    if (grid.childElementCount === 0) {
      const empty = document.createElement("p");
      empty.className = "shader-ide-quick-start-empty";
      empty.textContent = deps.text(state, "quickstart.empty");
      page.appendChild(empty);
    } else {
      page.appendChild(grid);
    }
    container.appendChild(page);
  }

  return { render };
}
