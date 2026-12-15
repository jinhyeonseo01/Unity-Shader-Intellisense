import { mountShaderIde } from "./bootstrap";

const roots = Array.from(document.querySelectorAll<HTMLElement>("[data-shader-ide-root]"));

if (roots.length > 0) {
  void mountShaderIde(roots).catch((error: unknown) => {
    console.error("[shader-ide] bootstrap failed", error);
  });
}
