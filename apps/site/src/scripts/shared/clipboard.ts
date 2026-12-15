type LegacyClipboardDocument = {
  execCommand?: (commandId: string) => boolean;
};

export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback path handles non-secure contexts and blocked clipboard permissions.
    }
  }

  if (typeof document === "undefined") return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  const activeElement = document.activeElement as HTMLElement | null;
  document.body.appendChild(textarea);
  textarea.select();

  let copied = false;
  try {
    copied = ((document as unknown as LegacyClipboardDocument).execCommand?.("copy")) ?? false;
  } catch {
    copied = false;
  }

  textarea.remove();
  if (activeElement && typeof activeElement.focus === "function") {
    activeElement.focus();
  }
  return copied;
}
