import { useCallback, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "./Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const sizes = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl"
};

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  isSaving = false,
  size = "md",
  initialFocusRef,
  closeLabel = "Close dialog",
  className,
  bodyClassName
}) {
  const dialogRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const savingRef = useRef(isSaving);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  savingRef.current = isSaving;
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (savingRef.current) return;
    onCloseRef.current?.();
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    restoreFocusRef.current =
      typeof document !== "undefined" ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTarget = () => {
      const node = dialogRef.current;
      if (!node) return;
      const preferred = initialFocusRef?.current;
      if (preferred && typeof preferred.focus === "function") {
        preferred.focus();
        return;
      }
      const focusables = Array.from(node.querySelectorAll(FOCUSABLE));
      const first = focusables.find((element) => element.offsetParent !== null);
      (first ?? node).focus();
    };

    const hasAnimationFrame = typeof requestAnimationFrame === "function";
    const frame = hasAnimationFrame ? requestAnimationFrame(focusTarget) : setTimeout(focusTarget, 0);

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!savingRef.current) {
          onCloseRef.current?.();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const node = dialogRef.current;
      if (!node) return;

      const focusables = Array.from(node.querySelectorAll(FOCUSABLE)).filter(
        (element) =>
          !element.hasAttribute("disabled") &&
          element.getAttribute("aria-hidden") !== "true" &&
          element.offsetParent !== null
      );

      if (focusables.length === 0) {
        event.preventDefault();
        node.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!node.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first || active === node) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (hasAnimationFrame) {
        cancelAnimationFrame(frame);
      } else {
        clearTimeout(frame);
      }
      const restore = restoreFocusRef.current;
      if (restore && typeof restore.focus === "function") {
        restore.focus();
      }
    };
  }, [isOpen, initialFocusRef]);

  if (!isOpen) return null;

  const content = (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-greenDeep/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-6 reduce-transparency:bg-greenDeep">
      <div className="absolute inset-0" aria-hidden="true" onMouseDown={requestClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cx(
          "relative z-10 flex w-full flex-col rounded-t-[16px] border border-line bg-surface-raised shadow-[0_22px_70px_#0a1f193b] outline-none sm:rounded-[16px]",
          sizes[size] ?? sizes.md,
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            {title ? (
              <h2
                id={titleId}
                className="text-[18px] font-extrabold leading-tight text-ink sm:text-[22px]"
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p id={descriptionId} className="mt-1 text-[13px] text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            aria-label={closeLabel}
            title={isSaving ? "Please wait until saving finishes" : closeLabel}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] text-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:h-10 sm:w-10"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div
          className={cx(
            "max-h-[calc(100vh-12rem)] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5",
            bodyClassName
          )}
        >
          {children}
        </div>
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-line px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}
