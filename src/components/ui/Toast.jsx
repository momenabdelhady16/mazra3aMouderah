import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from "./Icons";

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

const ToastContext = createContext(null);

const toneStyles = {
  success: "border-greenDeep/25 bg-surface-raised text-ink",
  error: "border-danger/50 bg-dangerSoft text-danger",
  warning: "border-[#eab308]/60 bg-[#fef9c3] text-[#7a5c00]",
  info: "border-green/30 bg-surface-raised text-ink"
};

const toneIcons = {
  success: CheckIcon,
  error: AlertIcon,
  warning: AlertIcon,
  info: InfoIcon
};

export function Toast({ tone = "info", title, description, onClose, className, ...rest }) {
  const Icon = toneIcons[tone] ?? InfoIcon;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "pointer-events-auto flex w-[min(92vw,26rem)] items-start gap-3 rounded-[12px] border px-4 py-3 shadow-[0_18px_54px_#18392a24]",
        toneStyles[tone] ?? toneStyles.info,
        className
      )}
      {...rest}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="text-[13px] font-extrabold break-words">{title}</p> : null}
        {description ? (
          <p className="text-[13px] leading-snug break-words opacity-90">{description}</p>
        ) : null}
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-current hover:bg-black/5 focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:h-8 sm:w-8"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

let toastCounter = 0;

export function ToastProvider({ children, duration = 4500 }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (toast) => {
      if (!toast) return null;
      const id = ++toastCounter;
      const normalized = typeof toast === "string" ? { title: toast } : toast;
      setToasts((current) => [...current, { ...normalized, id }]);
      const lifetime = normalized.duration ?? duration;
      if (lifetime > 0) {
        const timer = setTimeout(() => dismiss(id), lifetime);
        timers.current.set(id, timer);
      }
      return id;
    },
    [dismiss, duration]
  );

  useEffect(
    () => () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current.clear();
    },
    []
  );

  const value = useMemo(
    () => ({ showToast, dismiss, toasts }),
    [showToast, dismiss, toasts]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== "undefined"
        ? createPortal(
            <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:items-end">
              {toasts.map((toast) => (
                <Toast
                  key={toast.id}
                  tone={toast.tone}
                  title={toast.title}
                  description={toast.description}
                  onClose={() => dismiss(toast.id)}
                />
              ))}
            </div>,
            document.body
          )
        : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}

export default Toast;
