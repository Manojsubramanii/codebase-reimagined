import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import { Sheet, prepareLogo, type SlipData } from "@/components/Payslip";
import type { Lang } from "@/lib/payslipLabels";
import { getEmployeeFolder, getMonthFolder, uploadPdf } from "@/services/driveService";

export type BackupItem = { id: string; slip: SlipData };

export type BackupResult = {
  saved: string[]; // names of payslips uploaded
  failed: { name: string; error: string }[];
};

// Same Tamil font rules the Payslip dialog uses, so the PDF looks identical.
const TAMIL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap');
  .payslip-sheet { color: #000; background: #fff; }
  .payslip-sheet[lang="ta"] { font-family: 'Noto Sans Tamil', 'Latha', 'Nirmala UI', sans-serif; }
  .payslip-sheet[lang="ta"] * { letter-spacing: normal !important; text-transform: none !important; }
`;

async function slipToPdf(slip: SlipData, lang: Lang): Promise<Blob> {
  // Make sure the black logo is ready BEFORE the slip is rendered
  await prepareLogo();

  // Render the slip off-screen at a fixed width
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;background:#fff;";
  const style = document.createElement("style");
  style.textContent = TAMIL_CSS;
  host.appendChild(style);
  const mount = document.createElement("div");
  host.appendChild(mount);
  document.body.appendChild(host);

  const root = createRoot(mount);
  try {
    flushSync(() => root.render(createElement(Sheet, { s: slip, lang })));

    // Make sure fonts (including Tamil) and the logo are ready before capturing
    if (lang === "ta") {
      await document.fonts.load('16px "Noto Sans Tamil"', "அ").catch(() => undefined);
    }
    await document.fonts.ready;
    await Promise.all(
      Array.from(mount.querySelectorAll("img")).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((r) => {
              img.onload = img.onerror = () => r(null);
            }),
      ),
    );

    const el = mount.querySelector<HTMLElement>(".payslip-sheet")!;
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });

    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const maxW = 190;
    const maxH = 277;
    let w = maxW;
    let h = (canvas.height * w) / canvas.width;
    if (h > maxH) {
      h = maxH;
      w = (canvas.width * h) / canvas.height;
    }
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", (210 - w) / 2, 10, w, h);
    return pdf.output("blob");
  } finally {
    root.unmount();
    host.remove();
  }
}

// Only removes characters Google Drive / file systems cannot use. All languages (Tamil etc.) are kept.
const safe = (s: string) =>
  s
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "") || "employee";

/**
 * Builds a PDF for each payslip and uploads it to Google Drive: Payslips/<month>/<name>_<month>.pdf
 * Existing files with the same name are replaced. One failure does not stop the rest.
 */
export async function backupAllPayslips(opts: {
  items: BackupItem[];
  month: string;
  lang: Lang;
}): Promise<BackupResult> {
  const { items, month, lang } = opts;
  const result: BackupResult = { saved: [], failed: [] };
  if (items.length === 0) return result;

  const folderId = await getMonthFolder(month);

  // Count names so the short id is only added when two employees share a name
  const nameCount = new Map<string, number>();
  for (const { slip } of items)
    nameCount.set(safe(slip.name), (nameCount.get(safe(slip.name)) ?? 0) + 1);

  for (const { id, slip } of items) {
    try {
      const pdf = await slipToPdf(slip, lang);
      // id is "<month>_<employeeId>"; only for duplicate names add 4 characters of it
      const empId = id.slice(month.length + 1);
      const base = safe(slip.name);
      const suffix = (nameCount.get(base) ?? 0) > 1 ? `_${safe(empId).slice(0, 4)}` : "";
      // One folder per employee inside the month folder, with the payslip PDF inside it
      const empFolderId = await getEmployeeFolder(folderId, `${base}${suffix}`);
      await uploadPdf(empFolderId, `${base}${suffix}_${month}.pdf`, pdf);
      result.saved.push(slip.name);
    } catch (err) {
      console.error("payslip backup failed for", slip.name, err);
      result.failed.push({
        name: slip.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return result;
}
