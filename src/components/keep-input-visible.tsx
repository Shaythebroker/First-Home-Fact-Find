import { useEffect } from "react";

/**
 * On mobile, keep the focused text/figure field above the soft keyboard so
 * the typed value stays visible. Uses visualViewport when available.
 */
export function KeepInputVisible() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    let focused: HTMLElement | null = null;
    let frame = 0;
    const settleTimers: number[] = [];
    const spacerAttr = "data-keep-input-spacer";

    const clearSpacer = () => {
      document.querySelectorAll(`[${spacerAttr}]`).forEach((node) => node.remove());
      document.documentElement.style.removeProperty("--keep-input-pad");
    };

    const ensureScrollRoom = (el: HTMLElement, padBottom: number) => {
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      const rect = el.getBoundingClientRect();
      const needed =
        window.scrollY + rect.bottom + padBottom - (window.scrollY + window.innerHeight - 8);
      if (needed <= maxScroll) return;

      let spacer = document.querySelector<HTMLElement>(`[${spacerAttr}]`);
      if (!spacer) {
        spacer = document.createElement("div");
        spacer.setAttribute(spacerAttr, "true");
        spacer.setAttribute("aria-hidden", "true");
        spacer.style.cssText = "width:1px;pointer-events:none;flex-shrink:0;";
        document.body.appendChild(spacer);
      }
      const extra = Math.ceil(needed - maxScroll + 24);
      spacer.style.height = `${Math.max(extra, padBottom)}px`;
    };

    const isField = (node: EventTarget | null): node is HTMLElement => {
      if (!(node instanceof HTMLElement)) return false;
      if (node instanceof HTMLTextAreaElement) return true;
      if (node instanceof HTMLSelectElement) return true;
      if (!(node instanceof HTMLInputElement)) return false;
      const type = (node.type || "text").toLowerCase();
      return ![
        "button",
        "submit",
        "reset",
        "checkbox",
        "radio",
        "file",
        "hidden",
        "image",
        "range",
        "color",
      ].includes(type);
    };

    const visibleBounds = () => {
      const viewport = window.visualViewport;
      if (viewport) {
        return {
          top: viewport.offsetTop,
          bottom: viewport.offsetTop + viewport.height,
          height: viewport.height,
        };
      }
      return { top: 0, bottom: window.innerHeight, height: window.innerHeight };
    };

    const keepVisible = () => {
      frame = 0;
      const el = focused;
      if (!el || document.activeElement !== el) return;

      const bounds = visibleBounds();
      // Leave room above the keypad so the figure stays readable while typing.
      const padTop = 16;
      const padBottom = Math.max(96, Math.round(bounds.height * 0.18));
      ensureScrollRoom(el, padBottom);
      const rect = el.getBoundingClientRect();

      // Prefer parking the field in the upper-middle of the visible area.
      const targetCenter = bounds.top + bounds.height * 0.38;
      const fieldCenter = (rect.top + rect.bottom) / 2;
      let delta = 0;
      if (rect.bottom > bounds.bottom - padBottom || rect.top < bounds.top + padTop) {
        delta = fieldCenter - targetCenter;
      } else if (Math.abs(fieldCenter - targetCenter) > bounds.height * 0.22) {
        // Field is visible but still low — nudge it up while the keypad is open.
        if (fieldCenter > targetCenter) delta = fieldCenter - targetCenter;
      }
      if (Math.abs(delta) < 2) return;

      // Prefer scrolling a nearby scroll container; fall back to the window.
      const scroller = nearestScroller(el);
      if (scroller) {
        scroller.scrollBy({ top: delta, behavior: "smooth" });
      } else {
        window.scrollBy({ top: delta, behavior: "smooth" });
      }
    };

    const clearSettleTimers = () => {
      while (settleTimers.length) {
        window.clearTimeout(settleTimers.pop());
      }
    };

    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(keepVisible);
      clearSettleTimers();
      // iOS/Android open the keyboard a beat after focus; re-check then.
      settleTimers.push(window.setTimeout(keepVisible, 280));
      settleTimers.push(window.setTimeout(keepVisible, 560));
    };

    const onFocusIn = (event: FocusEvent) => {
      if (!isField(event.target)) return;
      focused = event.target;
      schedule();
    };

    const onFocusOut = () => {
      focused = null;
      clearSettleTimers();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      // Drop the spacer after the keyboard starts closing.
      window.setTimeout(clearSpacer, 180);
    };

    const onViewportChange = () => {
      if (focused) schedule();
    };

    const onInput = () => {
      if (focused) schedule();
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("input", onInput, true);
    window.visualViewport?.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("scroll", onViewportChange);
    window.addEventListener("resize", onViewportChange);

    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("input", onInput, true);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("scroll", onViewportChange);
      window.removeEventListener("resize", onViewportChange);
      clearSettleTimers();
      if (frame) cancelAnimationFrame(frame);
      clearSpacer();
    };
  }, []);

  return null;
}

function nearestScroller(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    const canScroll =
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 1;
    if (canScroll) return node;
    node = node.parentElement;
  }
  return null;
}
