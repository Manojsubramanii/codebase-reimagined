// src/services/driveService.ts
// Backs up files to the owner's Google Drive using Google Identity Services.
// Works even if the app login is email/password (it does NOT touch Firebase auth).
//
// Needs in .env:  VITE_GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const CLIENT_ID = import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string;
const ROOT_FOLDER = "Payslips Backup";

declare global {
  interface Window {
    google?: any;
  }
}

let cached: { token: string; expires: number } | null = null;

function loadGis(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load Google sign-in"));
    document.head.appendChild(s);
  });
}

/** Must be called from a click handler (opens the Google permission popup). */
export async function getDriveToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  if (!CLIENT_ID) throw new Error("VITE_GOOGLE_CLIENT_ID is missing in .env");
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (resp: any) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || "Google permission denied"));
          return;
        }
        cached = {
          token: resp.access_token,
          expires: Date.now() + Number(resp.expires_in ?? 3600) * 1000,
        };
        resolve(resp.access_token);
      },
      error_callback: (e: any) => reject(new Error(e?.type || "Google sign-in closed")),
    });
    client.requestAccessToken();
  });
}

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

async function findId(q: string, token: string): Promise<string | null> {
  const url = `${API}?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error("Drive search failed");
  const data = await res.json();
  return data.files?.[0]?.id ?? null;
}

async function findOrCreateFolder(name: string, token: string, parentId?: string) {
  const safe = name.replace(/'/g, "\\'");
  let q = `name='${safe}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  if (parentId) q += ` and '${parentId}' in parents`;
  const existing = await findId(q, token);
  if (existing) return existing;

  const res = await fetch(API, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!res.ok) throw new Error("Could not create Drive folder");
  return (await res.json()).id as string;
}

/** Uploads a file; if the same name already exists in the folder it is replaced (no duplicates). */
async function uploadOrUpdate(blob: Blob, name: string, folderId: string, token: string) {
  const safe = name.replace(/'/g, "\\'");
  const existing = await findId(
    `name='${safe}' and '${folderId}' in parents and trashed=false`,
    token,
  );

  if (existing) {
    const res = await fetch(
      `${UPLOAD}/${existing}?uploadType=media&fields=id,webViewLink`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": blob.type || "application/pdf" },
        body: blob,
      },
    );
    if (!res.ok) throw new Error("Drive update failed");
    return (await res.json()) as { id: string; webViewLink: string };
  }

  const form = new FormData();
  form.append(
    "metadata",
    new Blob(
      [JSON.stringify({ name, mimeType: blob.type || "application/pdf", parents: [folderId] })],
      { type: "application/json" },
    ),
  );
  form.append("file", blob);
  const res = await fetch(`${UPLOAD}?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error("Drive upload failed");
  return (await res.json()) as { id: string; webViewLink: string };
}

export type DriveResult = {
  saved: { id: string; name: string; link: string }[];
  failed: { id: string; name: string }[];
};

/**
 * Saves every payslip to:  Drive > Payslips Backup > <month> > Payslip_<name>_<month>.pdf
 * makePdf(item) must return the payslip as a PDF Blob (use your existing PDF code).
 */
export async function savePayslipsToDrive<T extends { id: string; employeeName: string }>(opts: {
  items: T[];
  month: string; // e.g. "2026-11"
  monthLabel?: string; // e.g. "November 2026" (used in folder and file names)
  makePdf: (item: T) => Promise<Blob>;
  onProgress?: (done: number, total: number) => void;
}): Promise<DriveResult> {
  const { items, month, makePdf, onProgress } = opts;
  const label = opts.monthLabel ?? month;
  const token = await getDriveToken();
  const root = await findOrCreateFolder(ROOT_FOLDER, token);
  const monthFolder = await findOrCreateFolder(label, token, root);

  const result: DriveResult = { saved: [], failed: [] };
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const name = `Payslip_${it.employeeName.replace(/[^\w\u0B80-\u0BFF-]+/g, "_")}_${label.replace(/\s+/g, "_")}.pdf`;
    try {
      const pdf = await makePdf(it);
      const file = await uploadOrUpdate(pdf, name, monthFolder, token);
      result.saved.push({ id: it.id, name, link: file.webViewLink });
    } catch (err) {
      console.error("drive save error:", name, err);
      result.failed.push({ id: it.id, name });
    }
    onProgress?.(i + 1, items.length);
  }
  return result;
}