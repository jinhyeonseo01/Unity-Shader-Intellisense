import type { ViewerLayout } from "../ui/layout";
import type {
  WorkspaceDialogAlertRequest,
  WorkspaceDialogApi,
  WorkspaceDialogChoiceRequest,
  WorkspaceDialogConfirmRequest,
  WorkspaceDialogInputRequest,
  WorkspaceDialogSelectRequest,
} from "../workspace/file-prompts";

type WorkspaceDialogLayout = Pick<
  ViewerLayout,
  | "workspaceDialogEl"
  | "workspaceDialogSurfaceEl"
  | "workspaceDialogTitleEl"
  | "workspaceDialogDescriptionEl"
  | "workspaceDialogErrorEl"
  | "workspaceDialogInputEl"
  | "workspaceDialogSelectEl"
  | "workspaceDialogCancelEl"
  | "workspaceDialogAlternateEl"
  | "workspaceDialogSubmitEl"
  | "workspaceDialogCloseEl"
>;

type WorkspaceDialogSubmitValue = string | string[] | boolean | null;

type WorkspaceDialogSession = {
  mode: "input" | "select" | "confirm" | "choice" | "alert";
  cancelValue: WorkspaceDialogSubmitValue;
  allowBackdropCancel: boolean;
  validate: (() => string | null) | null;
  submit: () => void;
  resolve: (value: WorkspaceDialogSubmitValue) => void;
};

function resolveSelectValues(selectEl: HTMLSelectElement): string[] {
  return [...selectEl.selectedOptions].map((option) => option.value);
}

function normalizeMultilineText(value: string | null | undefined): string {
  return String(value || "").trim();
}

export function createWorkspaceDialogController(layout: WorkspaceDialogLayout): {
  dialogApi: WorkspaceDialogApi;
} {
  let session: WorkspaceDialogSession | null = null;
  let restoreFocusTarget: HTMLElement | null = null;

  function syncDialogVisibility(): void {
    layout.workspaceDialogEl.hidden = !session;
    layout.workspaceDialogEl.setAttribute("aria-hidden", session ? "false" : "true");
  }

  function focusTriggerTarget(target: HTMLElement | null): void {
    if (!target || !target.isConnected) return;
    window.requestAnimationFrame(() => {
      if (target.isConnected) {
        target.focus();
      }
    });
  }

  function clearDialogFields(): void {
    layout.workspaceDialogTitleEl.textContent = "";
    layout.workspaceDialogDescriptionEl.textContent = "";
    layout.workspaceDialogDescriptionEl.hidden = true;
    layout.workspaceDialogErrorEl.textContent = "";
    layout.workspaceDialogErrorEl.hidden = true;
    layout.workspaceDialogInputEl.value = "";
    layout.workspaceDialogInputEl.placeholder = "";
    layout.workspaceDialogInputEl.hidden = true;
    layout.workspaceDialogInputEl.disabled = false;
    layout.workspaceDialogSelectEl.hidden = true;
    layout.workspaceDialogSelectEl.disabled = false;
    layout.workspaceDialogSelectEl.multiple = false;
    layout.workspaceDialogSelectEl.size = 1;
    layout.workspaceDialogSelectEl.replaceChildren();
    layout.workspaceDialogCancelEl.hidden = false;
    layout.workspaceDialogAlternateEl.hidden = true;
    layout.workspaceDialogAlternateEl.textContent = "";
    layout.workspaceDialogSubmitEl.disabled = false;
    layout.workspaceDialogEl.dataset.mode = "";
    layout.workspaceDialogEl.dataset.tone = "default";
  }

  function closeDialog(result: WorkspaceDialogSubmitValue): void {
    const activeSession = session;
    if (!activeSession) return;
    session = null;
    clearDialogFields();
    syncDialogVisibility();
    activeSession.resolve(result);
    focusTriggerTarget(restoreFocusTarget);
    restoreFocusTarget = null;
  }

  function replaceSession(nextSession: WorkspaceDialogSession): void {
    if (session) {
      const previous = session;
      session = null;
      previous.resolve(previous.cancelValue);
    }
    clearDialogFields();
    restoreFocusTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    session = nextSession;
    syncDialogVisibility();
  }

  function setDialogCopy(title: string, description?: string): void {
    layout.workspaceDialogTitleEl.textContent = title;
    const normalizedDescription = normalizeMultilineText(description);
    layout.workspaceDialogDescriptionEl.textContent = normalizedDescription;
    layout.workspaceDialogDescriptionEl.hidden = !normalizedDescription;
  }

  function setDialogError(message: string | null): void {
    const normalized = normalizeMultilineText(message);
    layout.workspaceDialogErrorEl.textContent = normalized;
    layout.workspaceDialogErrorEl.hidden = !normalized;
    layout.workspaceDialogSubmitEl.disabled = !!normalized;
  }

  function openInput(request: WorkspaceDialogInputRequest): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      const validate = (value: string): string | null => request.validate?.(value) || null;
      replaceSession({
        mode: "input",
        cancelValue: null,
        allowBackdropCancel: !!request.allowBackdropCancel,
        validate: () => validate(layout.workspaceDialogInputEl.value),
        resolve: (value) => {
          resolve(typeof value === "string" ? value : null);
        },
        submit: () => {
          const value = layout.workspaceDialogInputEl.value;
          const error = validate(value);
          if (error) {
            setDialogError(error);
            layout.workspaceDialogInputEl.focus();
            layout.workspaceDialogInputEl.select();
            return;
          }
          closeDialog(value);
        },
      });
      layout.workspaceDialogEl.dataset.mode = "input";
      layout.workspaceDialogEl.dataset.tone = request.tone || "default";
      setDialogCopy(request.title, request.description);
      layout.workspaceDialogCancelEl.textContent = request.cancelLabel;
      layout.workspaceDialogSubmitEl.textContent = request.submitLabel;
      layout.workspaceDialogInputEl.hidden = false;
      layout.workspaceDialogInputEl.placeholder = request.placeholder || "";
      layout.workspaceDialogInputEl.value = request.defaultValue || "";
      setDialogError(validate(layout.workspaceDialogInputEl.value));
      window.requestAnimationFrame(() => {
        layout.workspaceDialogInputEl.focus();
        layout.workspaceDialogInputEl.select();
      });
    });
  }

  function openSelect(request: WorkspaceDialogSelectRequest): Promise<string | string[] | null> {
    return new Promise<string | string[] | null>((resolve) => {
      const initialValues = request.multiple
        ? new Set(Array.isArray(request.defaultValue) ? request.defaultValue : [])
        : new Set(
          typeof request.defaultValue === "string" && request.defaultValue
            ? [request.defaultValue]
            : [],
        );
      const validate = (): string | null => {
        const current = request.multiple
          ? resolveSelectValues(layout.workspaceDialogSelectEl)
          : (layout.workspaceDialogSelectEl.value || "");
        return request.validate?.(current) || null;
      };
      replaceSession({
        mode: "select",
        cancelValue: null,
        allowBackdropCancel: !!request.allowBackdropCancel,
        validate,
        resolve: (value) => {
          if (Array.isArray(value)) {
            resolve(value);
            return;
          }
          resolve(typeof value === "string" ? value : null);
        },
        submit: () => {
          const error = validate();
          if (error) {
            setDialogError(error);
            layout.workspaceDialogSelectEl.focus();
            return;
          }
          closeDialog(
            request.multiple
              ? resolveSelectValues(layout.workspaceDialogSelectEl)
              : (layout.workspaceDialogSelectEl.value || null),
          );
        },
      });
      layout.workspaceDialogEl.dataset.mode = "select";
      layout.workspaceDialogEl.dataset.tone = request.tone || "default";
      setDialogCopy(request.title, request.description);
      layout.workspaceDialogCancelEl.textContent = request.cancelLabel;
      layout.workspaceDialogSubmitEl.textContent = request.submitLabel;
      layout.workspaceDialogSelectEl.hidden = false;
      layout.workspaceDialogSelectEl.multiple = !!request.multiple;
      layout.workspaceDialogSelectEl.size = request.multiple
        ? Math.max(4, Math.min(8, request.options.length || 4))
        : 1;
      for (const option of request.options) {
        const optionEl = document.createElement("option");
        optionEl.value = option.value;
        optionEl.textContent = option.description
          ? `${option.label} — ${option.description}`
          : option.label;
        optionEl.selected = initialValues.has(option.value);
        layout.workspaceDialogSelectEl.appendChild(optionEl);
      }
      if (!request.multiple && !layout.workspaceDialogSelectEl.selectedOptions.length && request.options[0]) {
        layout.workspaceDialogSelectEl.value = request.options[0].value;
      }
      setDialogError(validate());
      window.requestAnimationFrame(() => {
        layout.workspaceDialogSelectEl.focus();
      });
    });
  }

  function openConfirm(request: WorkspaceDialogConfirmRequest): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      replaceSession({
        mode: "confirm",
        cancelValue: false,
        allowBackdropCancel: request.allowBackdropCancel ?? true,
        validate: null,
        resolve: (value) => {
          resolve(value === true);
        },
        submit: () => {
          closeDialog(true);
        },
      });
      layout.workspaceDialogEl.dataset.mode = "confirm";
      layout.workspaceDialogEl.dataset.tone = request.tone || "danger";
      setDialogCopy(request.title, request.description);
      layout.workspaceDialogCancelEl.textContent = request.cancelLabel;
      layout.workspaceDialogSubmitEl.textContent = request.submitLabel;
      setDialogError(null);
      window.requestAnimationFrame(() => {
        layout.workspaceDialogSubmitEl.focus();
      });
    });
  }

  function openChoice(request: WorkspaceDialogChoiceRequest): Promise<"submit" | "alternate" | null> {
    return new Promise<"submit" | "alternate" | null>((resolve) => {
      replaceSession({
        mode: "choice",
        cancelValue: null,
        allowBackdropCancel: request.allowBackdropCancel ?? true,
        validate: null,
        resolve: (value) => {
          resolve(value === "submit" || value === "alternate" ? value : null);
        },
        submit: () => {
          closeDialog("submit");
        },
      });
      layout.workspaceDialogEl.dataset.mode = "choice";
      layout.workspaceDialogEl.dataset.tone = request.tone || "default";
      setDialogCopy(request.title, request.description);
      layout.workspaceDialogCancelEl.textContent = request.cancelLabel;
      layout.workspaceDialogAlternateEl.textContent = request.alternateLabel;
      layout.workspaceDialogAlternateEl.hidden = false;
      layout.workspaceDialogSubmitEl.textContent = request.submitLabel;
      setDialogError(null);
      window.requestAnimationFrame(() => {
        layout.workspaceDialogSubmitEl.focus();
      });
    });
  }

  function openAlert(request: WorkspaceDialogAlertRequest): Promise<void> {
    return new Promise<void>((resolve) => {
      replaceSession({
        mode: "alert",
        cancelValue: null,
        allowBackdropCancel: request.allowBackdropCancel ?? true,
        validate: null,
        resolve: () => resolve(),
        submit: () => {
          closeDialog(null);
        },
      });
      layout.workspaceDialogEl.dataset.mode = "alert";
      layout.workspaceDialogEl.dataset.tone = request.tone || "default";
      setDialogCopy(request.title, request.description);
      layout.workspaceDialogCancelEl.hidden = true;
      layout.workspaceDialogSubmitEl.textContent = request.submitLabel;
      setDialogError(null);
      window.requestAnimationFrame(() => {
        layout.workspaceDialogSubmitEl.focus();
      });
    });
  }

  function cancelDialog(): void {
    if (!session) return;
    closeDialog(session.cancelValue);
  }

  function submitDialog(): void {
    session?.submit();
  }

  layout.workspaceDialogCloseEl.addEventListener("click", () => {
    cancelDialog();
  });
  layout.workspaceDialogCancelEl.addEventListener("click", () => {
    cancelDialog();
  });
  layout.workspaceDialogAlternateEl.addEventListener("click", () => {
    if (session?.mode === "choice") closeDialog("alternate");
  });
  layout.workspaceDialogSubmitEl.addEventListener("click", () => {
    submitDialog();
  });
  layout.workspaceDialogInputEl.addEventListener("input", () => {
    if (!session || session.mode !== "input") return;
    setDialogError(session.validate?.() || null);
  });
  layout.workspaceDialogSelectEl.addEventListener("change", () => {
    if (!session || session.mode !== "select") return;
    setDialogError(session.validate?.() || null);
  });
  layout.workspaceDialogEl.addEventListener("pointerdown", (event) => {
    if (!session || event.target !== layout.workspaceDialogEl) return;
    if (session.allowBackdropCancel) {
      cancelDialog();
    }
  });
  layout.workspaceDialogSurfaceEl.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
  });
  layout.workspaceDialogEl.addEventListener("keydown", (event) => {
    if (!session) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelDialog();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // Enter on a focused button presses that button (Keep Both, Cancel).
      if (event.target instanceof HTMLButtonElement && event.target !== layout.workspaceDialogSubmitEl) return;
      event.preventDefault();
      event.stopPropagation();
      submitDialog();
    }
  });

  clearDialogFields();
  syncDialogVisibility();

  return {
    dialogApi: {
      openInput,
      openSelect,
      openConfirm,
      openChoice,
      openAlert,
    },
  };
}
