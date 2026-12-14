// src/components/ResultModal.tsx
import { useEffect, useRef } from "react";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  message?: string;
  okLabel: string;
  variant?: "success" | "error";
};

export function ResultModal({
  open,
  onClose,
  title,
  message,
  okLabel,
  variant = "success",
}: Props) {
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const ok = variant === "success";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
      >
        <div
          className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full text-3xl ${ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}
        >
          {ok ? "✓" : "!"}
        </div>
        <h2 id="result-title" className="text-lg font-bold leading-relaxed">
          {title}
        </h2>
        {message && <p className="mt-1 text-sm leading-relaxed text-neutral-600">{message}</p>}
        <button
          ref={btn}
          onClick={onClose}
          className="mt-5 w-full rounded-lg bg-[#510A06] px-4 py-3 font-bold text-[#FBF4E6]"
        >
          {okLabel}
        </button>
      </div>
    </div>
  );
}
