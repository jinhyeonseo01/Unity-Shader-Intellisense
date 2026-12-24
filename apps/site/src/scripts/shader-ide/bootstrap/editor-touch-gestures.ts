import { isNarrowLayout } from "../ui/narrow-layout";
import type { RuntimeState } from "./runtime-state-types";
import { normalizeEditorZoomPercent } from "./settings-editor";

// Touch on the code in the narrow (phone) layout. Monaco picks its touch
// handling from the user agent: on some phones a touch is a mouse press, so
// the first finger on the code focuses the text area and a drag to scroll
// opens the keyboard. Here the IDE owns touches on the code instead:
// a drag scrolls (and keeps gliding after a flick), a tap that lifts in place
// places the cursor and focuses the editor, a press held in place shows the
// hover of the word under it (a phone has no mouse to rest on a word), and two
// fingers pinch the zoom of the zoom control. During a pinch the code is scaled as a picture under the
// fingers; the zoom is applied once when they lift, because each zoom step
// changes Monaco's font (half-pixel sizes, whole-pixel line heights) and lays
// the text out again, which shows as jumps when done on every move. Touch events never reach Monaco, so its own handling
// cannot focus the editor halfway through a drag. Mouse, pen and wide
// layouts keep Monaco's own handling.
//
// Closing the on-screen keyboard (the back button) leaves the focus in
// Monaco's text area, and Android Chrome opens the keyboard again when a
// touch ends while an editable element has the focus. So a drag or pinch
// that starts while the editor has the focus but the keyboard is closed
// takes the focus away first; a tap gives it back.

// Movement that still counts as a tap, and how long a tap may be held
// (a longer press is the browser's context menu).
const TAP_SLOP_PX = 10;
const TAP_MAX_DURATION_MS = 500;
// A press held this long without moving shows the hover. Shorter than the tap
// limit, so a press is a tap or a hover, never both.
const LONG_PRESS_MS = 450;
// Glide after a flick: speed kept per 16 ms frame, and the speed it stops at.
const FLING_DECAY_PER_FRAME = 0.95;
const FLING_MIN_SPEED_PX_PER_MS = 0.02;
const FLING_SAMPLE_WINDOW_MS = 100;
// How much shorter than the window the visible area must be for the
// on-screen keyboard to count as open.
const KEYBOARD_MIN_HEIGHT_PX = 120;

// Touches on these stay Monaco's: hovers, the find widget, peek views and
// the scrollbars handle their own touches.
const MONACO_OWN_TOUCH_AREAS = ".contentWidgets, .overflowingContentWidgets, .overlayWidgets, .view-zones, .scrollbar, .minimap";

// Monaco's content hover controller. Its public command shows the hover at the
// cursor, which would move the cursor; this shows it at any range.
type ContentHoverController = {
  showContentHover(range: unknown, mode: number, source: number, focus: boolean): void;
  hideContentHover(): void;
};
const CONTENT_HOVER_CONTRIBUTION_ID = "editor.contrib.contentHover";
const HOVER_START_IMMEDIATE = 1;
const HOVER_SOURCE_MOUSE = 0;

type TouchGesture = {
  mode: "tap" | "pan" | "pinch" | "hover" | "none";
  startedAt: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  samples: { time: number; x: number; y: number }[];
  pinchStartDistance: number;
  pinchStartZoom: number;
  /** The zoom the fingers ask for, applied when they lift. */
  pinchZoom: number;
  /** Midpoint of the two fingers: where the pinch began and where they are now. */
  pinchOrigin: { x: number; y: number };
  pinchMidpoint: { x: number; y: number };
};

export function installEditorTouchGestures(
  state: RuntimeState,
  deps: { setEditorZoomPercent: (nextPercent: number, options: { persist: boolean }) => void },
): void {
  const container = state.layout.editorEl;
  let gesture: TouchGesture | null = null;
  let flingFrame = 0;
  let longPressTimer = 0;
  // Android may still send a context menu event for the held press.
  let suppressContextMenuUntil = 0;

  const hoverController = (): ContentHoverController | null => {
    const contribution = state.editor.getContribution(CONTENT_HOVER_CONTRIBUTION_ID) as Partial<ContentHoverController> | null;
    return typeof contribution?.showContentHover === "function" && typeof contribution.hideContentHover === "function"
      ? contribution as ContentHoverController
      : null;
  };

  const cancelLongPress = (): void => {
    window.clearTimeout(longPressTimer);
    longPressTimer = 0;
  };

  // The hover of the word under the point (or of the point itself between words).
  const showHoverAt = (clientX: number, clientY: number): void => {
    const position = state.editor.getTargetAtClientPoint(clientX, clientY)?.position;
    const model = state.editor.getModel();
    const controller = hoverController();
    if (!position || !model || !controller) return;
    const word = model.getWordAtPosition(position);
    const range = word
      ? new state.monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn)
      : new state.monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column);
    controller.showContentHover(range, HOVER_START_IMMEDIATE, HOVER_SOURCE_MOUSE, false);
  };

  const ownsTouchAt = (target: EventTarget | null): boolean => {
    if (!isNarrowLayout() || !(target instanceof Element)) return false;
    return !!target.closest(".monaco-editor .overflow-guard") && !target.closest(MONACO_OWN_TOUCH_AREAS);
  };

  const stopFling = (): boolean => {
    if (!flingFrame) return false;
    window.cancelAnimationFrame(flingFrame);
    flingFrame = 0;
    return true;
  };

  const scrollBy = (dx: number, dy: number): void => {
    state.editor.setScrollPosition({
      scrollLeft: state.editor.getScrollLeft() - dx,
      scrollTop: state.editor.getScrollTop() - dy,
    }, state.monaco.editor.ScrollType.Immediate);
  };

  const startFling = (samples: TouchGesture["samples"]): void => {
    const last = samples[samples.length - 1];
    const first = samples.find((sample) => last && last.time - sample.time <= FLING_SAMPLE_WINDOW_MS);
    if (!first || !last || last.time === first.time) return;
    let vx = (last.x - first.x) / (last.time - first.time);
    let vy = (last.y - first.y) / (last.time - first.time);
    let previous = performance.now();
    const step = (now: number) => {
      const dt = Math.max(1, now - previous);
      previous = now;
      const decay = FLING_DECAY_PER_FRAME ** (dt / 16);
      vx *= decay;
      vy *= decay;
      if (Math.hypot(vx, vy) < FLING_MIN_SPEED_PX_PER_MS) {
        flingFrame = 0;
        return;
      }
      scrollBy(vx * dt, vy * dt);
      flingFrame = window.requestAnimationFrame(step);
    };
    flingFrame = window.requestAnimationFrame(step);
  };

  const keyboardOpen = (): boolean => {
    const viewport = window.visualViewport;
    return !!viewport && window.innerHeight - viewport.height * viewport.scale > KEYBOARD_MIN_HEIGHT_PX;
  };

  const releaseFocusWithoutKeyboard = (): void => {
    if (!state.editor.hasTextFocus() || keyboardOpen()) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && container.contains(focused)) focused.blur();
  };

  const placeCursorAndFocus = (clientX: number, clientY: number): void => {
    const position = state.editor.getTargetAtClientPoint(clientX, clientY)?.position;
    if (position) {
      state.editor.setPosition(position);
      state.editor.revealPosition(position, state.monaco.editor.ScrollType.Smooth);
    }
    state.editor.focus();
  };

  const midpoint = (touches: TouchList): { x: number; y: number } => ({
    x: (touches[0]!.clientX + touches[1]!.clientX) / 2,
    y: (touches[0]!.clientY + touches[1]!.clientY) / 2,
  });

  const pinchSurface = (): HTMLElement | null => container.querySelector<HTMLElement>(".monaco-editor .overflow-guard");

  // Shows the pinch: the code scaled about the point where the fingers began,
  // moved with their midpoint. The container clips what grows past it.
  const previewPinch = (pinch: TouchGesture): void => {
    const surface = pinchSurface();
    if (!surface) return;
    const scale = pinch.pinchZoom / pinch.pinchStartZoom;
    const rect = surface.getBoundingClientRect();
    if (!surface.style.transform) {
      container.style.overflow = "hidden";
      surface.style.transformOrigin = `${pinch.pinchOrigin.x - rect.left}px ${pinch.pinchOrigin.y - rect.top}px`;
    }
    const dx = pinch.pinchMidpoint.x - pinch.pinchOrigin.x;
    const dy = pinch.pinchMidpoint.y - pinch.pinchOrigin.y;
    surface.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
  };

  // Applies the zoom, then scrolls so the code the fingers hold is under them
  // again. The held point is found as an editor position (line, column and
  // the offset inside that line) so wrapped lines and Monaco's own zoom level
  // map it the same way the new layout draws it.
  const finishPinch = (pinch: TouchGesture): void => {
    const surface = pinchSurface();
    if (surface) {
      surface.style.transform = "";
      surface.style.transformOrigin = "";
      container.style.overflow = "";
    }
    // The preview scales about the starting midpoint and moves it with the
    // fingers, so the code they hold is the code that was under that point.
    const held = state.editor.getTargetAtClientPoint(pinch.pinchOrigin.x, pinch.pinchOrigin.y)?.position;
    const anchor = held && state.editor.getScrolledVisiblePosition(held);
    const rect = (surface ?? container).getBoundingClientRect();
    const { EditorOption } = state.monaco.editor;
    // Line heights are whole pixels, so the point inside the line scales by
    // the line height and character width the new font really has.
    const lineHeight = () => state.editor.getOption(EditorOption.lineHeight);
    const charWidth = () => state.editor.getOption(EditorOption.fontInfo).typicalHalfwidthCharacterWidth;
    const before = { lineHeight: lineHeight(), charWidth: charWidth() };
    deps.setEditorZoomPercent(pinch.pinchZoom, { persist: true });
    if (!held || !anchor) return;
    const offsetY = (pinch.pinchOrigin.y - rect.top - anchor.top) * (lineHeight() / before.lineHeight);
    const offsetX = (pinch.pinchOrigin.x - rect.left - anchor.left) * (charWidth() / before.charWidth);
    const { contentLeft } = state.editor.getLayoutInfo();
    state.editor.setScrollPosition({
      scrollTop: state.editor.getTopForPosition(held.lineNumber, held.column) + offsetY - (pinch.pinchMidpoint.y - rect.top),
      scrollLeft: state.editor.getOffsetForColumn(held.lineNumber, held.column) + contentLeft + offsetX - (pinch.pinchMidpoint.x - rect.left),
    }, state.monaco.editor.ScrollType.Immediate);
  };

  const touchDistance = (touches: TouchList): number => {
    const a = touches[0]!;
    const b = touches[1]!;
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };

  // Touch pointer events would reach Monaco's mouse handling, which focuses
  // the editor on the press; touches the IDE owns stop here.
  const swallowTouchPointer = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") return;
    if (!gesture && !ownsTouchAt(event.target)) return;
    event.stopPropagation();
  };
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) {
    container.addEventListener(type, swallowTouchPointer, true);
  }

  container.addEventListener("touchstart", (event) => {
    if (!gesture && !ownsTouchAt(event.target)) return;
    // Stopped before Monaco's own touch gestures, and without the mouse
    // events and click the browser would send after a tap.
    event.preventDefault();
    event.stopPropagation();
    const wasGliding = stopFling();
    cancelLongPress();
    if (!gesture) {
      hoverController()?.hideContentHover();
      const touch = event.changedTouches[0]!;
      gesture = {
        // A touch that stops a glide only stops it, as native scrolling does.
        mode: wasGliding ? "none" : "tap",
        startedAt: event.timeStamp,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        samples: [{ time: event.timeStamp, x: touch.clientX, y: touch.clientY }],
        pinchStartDistance: 0,
        pinchStartZoom: state.codeZoomPercent,
        pinchZoom: state.codeZoomPercent,
        pinchOrigin: { x: touch.clientX, y: touch.clientY },
        pinchMidpoint: { x: touch.clientX, y: touch.clientY },
      };
      if (gesture.mode === "tap") {
        const pressed = gesture;
        longPressTimer = window.setTimeout(() => {
          longPressTimer = 0;
          if (gesture !== pressed || pressed.mode !== "tap") return;
          pressed.mode = "hover";
          suppressContextMenuUntil = performance.now() + 1000;
          releaseFocusWithoutKeyboard();
          showHoverAt(pressed.startX, pressed.startY);
        }, LONG_PRESS_MS);
      }
    }
    if (event.touches.length >= 2 && gesture.mode !== "pinch") {
      gesture.mode = "pinch";
      releaseFocusWithoutKeyboard();
      gesture.pinchStartDistance = touchDistance(event.touches);
      gesture.pinchStartZoom = state.codeZoomPercent;
      gesture.pinchZoom = state.codeZoomPercent;
      gesture.pinchOrigin = midpoint(event.touches);
      gesture.pinchMidpoint = gesture.pinchOrigin;
    }
  }, { capture: true, passive: false });

  container.addEventListener("touchmove", (event) => {
    if (!gesture) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture.mode === "pinch") {
      if (event.touches.length < 2 || gesture.pinchStartDistance <= 0) return;
      const ratio = touchDistance(event.touches) / gesture.pinchStartDistance;
      gesture.pinchZoom = normalizeEditorZoomPercent(gesture.pinchStartZoom * ratio);
      gesture.pinchMidpoint = midpoint(event.touches);
      previewPinch(gesture);
      return;
    }
    // A held press that showed the hover keeps it until the finger lifts.
    if (gesture.mode === "hover") return;
    const touch = event.touches[0];
    if (!touch) return;
    if (gesture.mode !== "pan") {
      if (Math.hypot(touch.clientX - gesture.startX, touch.clientY - gesture.startY) < TAP_SLOP_PX) return;
      // Past the tap distance: a drag, scrolled from where the finger landed.
      cancelLongPress();
      gesture.mode = "pan";
      releaseFocusWithoutKeyboard();
      gesture.lastX = gesture.startX;
      gesture.lastY = gesture.startY;
    }
    scrollBy(touch.clientX - gesture.lastX, touch.clientY - gesture.lastY);
    gesture.lastX = touch.clientX;
    gesture.lastY = touch.clientY;
    gesture.samples.push({ time: event.timeStamp, x: touch.clientX, y: touch.clientY });
    if (gesture.samples.length > 20) gesture.samples.shift();
  }, { capture: true, passive: false });

  const finishTouch = (event: TouchEvent): void => {
    if (!gesture) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    // A pinch ends when the last finger lifts; the finger left does nothing.
    if (event.touches.length > 0) return;
    cancelLongPress();
    const finished = gesture;
    gesture = null;
    if (finished.mode === "pinch") {
      finishPinch(finished);
      return;
    }
    if (event.type !== "touchend") return;
    if (finished.mode === "tap" && event.timeStamp - finished.startedAt <= TAP_MAX_DURATION_MS) {
      placeCursorAndFocus(finished.startX, finished.startY);
    } else if (finished.mode === "pan") {
      startFling(finished.samples);
    }
  };
  container.addEventListener("contextmenu", (event) => {
    if (performance.now() > suppressContextMenuUntil || !ownsTouchAt(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  container.addEventListener("touchend", finishTouch, true);
  container.addEventListener("touchcancel", finishTouch, true);
}
