// src/services/payslipBackup.tsx
// 1) Turns each payslip into a PDF (looks exactly like your printed payslip, Tamil included)
// 2) Uploads all PDFs to Google Drive:  Payslips Backup > November 2026 > Payslip_Name_November_2026.pdf
// 3) ONLY the payslips that reached Drive successfully are then deleted from Firebase.
//
// Install once:  npm i jspdf html2canvas-pro
// (html2canvas-pro is used because Tailwind v4 colours break the plain html2canvas)
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import { Sheet, type SlipData } from "@/components/Payslip"; // adjust path if different
import type { Lang } from "@/lib/payslipLabels";
import { savePayslipsToDrive, type DriveResult } from "@/services/driveService";

const FONT_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap');
  .payslip-sheet[lang="ta"] { font-family: 'Noto Sans Tamil', 'Latha', 'Nirmala UI', sans-serif; }
  .payslip-sheet[lang="ta"] * { letter-spacing: normal !important; text-transform: none !important; }
  .payslip-sheet { box-shadow: none !important; margin: 0 !important; max-width: none !important; width: 800px; }
`;

/** Renders one payslip off-screen and returns it as an A4 PDF Blob. */
export async function makePayslipPdf(slip: SlipData, lang: Lang): Promise<Blob> {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;background:#fff;";
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <>
          <style>{FONT_CSS}</style>
          <Sheet s={slip} lang={lang} />
        </>,
      ),
    );

    // wait for logo + fonts
    await Promise.all(
      [...host.querySelectorAll("img")].map((img) =>
        img.complete
          ? null
          : new Promise((res) => {
              img.onload = img.onerror = () => res(null);
            }),
      ),
    );
    await document.fonts.ready;
    await new Promise((r) => setTimeout(r, 300));

    const el = host.querySelector("article") as HTMLElement;
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });

    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    let w = maxW;
    let h = (canvas.height / canvas.width) * w;
    if (h > maxH) {
      h = maxH;
      w = (canvas.width / canvas.height) * h;
    }
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", (pageW - w) / 2, margin, w, h);
    return pdf.output("blob");
  } finally {
    root.unmount();
    host.remove();
  }
}

export type BackupResult = DriveResult & { deleted: number };

/**
 * Call this when the owner taps "Save all".
 * items: every payslip of the month. `id` = the Firebase document id of that payslip.
 * deleteFromFirebase: receives ONLY the ids that were safely saved to Drive.
 */
export async function backupAllPayslips(opts: {
  items: { id: string; slip: SlipData }[];
  month: string; // "2026-11"
  lang: Lang;
  deleteFromFirebase?: (ids: string[]) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
}): Promise<BackupResult> {
  const { items, month, lang, deleteFromFirebase, onProgress } = opts;
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  }); // "November 2026"

  // Two employees with the same name must not overwrite each other's file
  const seen = new Map<string, number>();
  const named = items.map((i) => {
    const n = (seen.get(i.slip.name) ?? 0) + 1;
    seen.set(i.slip.name, n);
    return { id: i.id, employeeName: n > 1 ? `${i.slip.name}_${n}` : i.slip.name };
  });
  const byId = new Map(items.map((i) => [i.id, i.slip]));

  const result = await savePayslipsToDrive({
    items: named,
    month,
    monthLabel,
    makePdf: (it) => makePayslipPdf(byId.get(it.id)!, lang),
    ...(onProgress ? { onProgress } : {}),
  });

  let deleted = 0;
  if (deleteFromFirebase && result.saved.length > 0) {
    await deleteFromFirebase(result.saved.map((s) => s.id));
    deleted = result.saved.length;
  }
  return { ...result, deleted };
}