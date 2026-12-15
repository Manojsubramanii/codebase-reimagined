// src/lib/i18n.ts
import { useSyncExternalStore } from "react";

export type Lang = "ta" | "en";

const en = {
  pageTitle: "Today's attendance",
  employee: "Employee",
  status: "Status",
  present: "Present",
  absent: "Absent",
  late: "Late",
  halfDay: "Half day",
  leave: "Leave",
  note: "Note",
  submit: "Submit",
  submitting: "Submitting…",
  successTitle: "Submitted successfully",
  successMsg: "Today's attendance has been saved.",
  errorTitle: "Could not submit",
  errorMsg: "Please try again.",
  ok: "OK",
  logout: "Log out",
};

const ta: Record<keyof typeof en, string> = {
  pageTitle: "இன்றைய வருகைப் பதிவு",
  employee: "ஊழியர்",
  status: "நிலை",
  present: "வருகை",
  absent: "வரவில்லை",
  late: "தாமதம்",
  halfDay: "அரை நாள்",
  leave: "விடுப்பு",
  note: "குறிப்பு",
  submit: "சமர்ப்பிக்கவும்",
  submitting: "சமர்ப்பிக்கப்படுகிறது…",
  successTitle: "வெற்றிகரமாக சமர்ப்பிக்கப்பட்டது",
  successMsg: "இன்றைய வருகைப் பதிவு சேமிக்கப்பட்டது.",
  errorTitle: "சமர்ப்பிக்க முடியவில்லை",
  errorMsg: "மீண்டும் முயற்சிக்கவும்.",
  ok: "சரி",
  logout: "வெளியேறு",
};

type Key = keyof typeof en;
const listeners = new Set<() => void>();
let lang: Lang =
  (typeof localStorage !== "undefined" && (localStorage.getItem("lang") as Lang)) || "ta";

export function setLang(l: Lang) {
  lang = l;
  localStorage.setItem("lang", l);
  listeners.forEach((f) => f());
}

export function useT() {
  const l = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => lang,
    () => "ta" as Lang,
  );
  return { t: (k: Key) => (l === "ta" ? ta : en)[k], lang: l, setLang };
}
