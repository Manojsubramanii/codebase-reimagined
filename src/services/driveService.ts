const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ROOT_FOLDER_NAME = "Payslips";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const CLIENT_ID = import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string;

let cached: { token: string; expires: number } | null = null;
const folderCache = new Map<string, string>(); // "parentId/name" -> folderId

// Load Google's sign-in script early so the popup opens instantly on click
let gisReady: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (gisReady) return gisReady;
  gisReady = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => resolve();
    s.onerror = () => {
      gisReady = null;
      reject(new Error("Could not load Google sign-in."));
    };
    document.head.appendChild(s);
  });
  return gisReady;
}
if (typeof window !== "undefined") void loadGis().catch(() => undefined);

/**
 * Opens the Google permission popup (if needed) and returns a Drive access token.
 * Must be called directly from a click, or the browser will block the popup.
 * This does NOT touch your Firebase login, so any Google account can be used for Drive.
 */
export async function getDriveToken(): Promise<string> {
  if (cached && cached.expires > Date.now()) return cached.token;
  if (!CLIENT_ID) throw new Error("VITE_GOOGLE_CLIENT_ID is missing.");
  await loadGis();

  return new Promise<string>((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const google = (window as any).google;
    const client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      callback: (resp: any) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || "No token received."));
          return;
        }
        cached = {
          token: resp.access_token,
          expires: Date.now() + (Number(resp.expires_in ?? 3600) - 600) * 1000,
        };
        resolve(resp.access_token);
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      error_callback: (err: any) => reject(new Error(err?.type || "Google popup failed.")),
    });
    client.requestAccessToken();
  });
}

async function drive(path: string, init: RequestInit = {}, upload = false) {
  const token = await getDriveToken();
  const base = upload
    ? "https://www.googleapis.com/upload/drive/v3"
    : "https://www.googleapis.com/drive/v3";
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401) cached = null; // force a new token next time
  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`);
  return res.json();
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function findOne(
  name: string,
  parentId: string | null,
  folder: boolean,
): Promise<string | null> {
  const parts = [`name='${esc(name)}'`, "trashed=false"];
  parts.push(folder ? `mimeType='${FOLDER_MIME}'` : `mimeType!='${FOLDER_MIME}'`);
  if (parentId) parts.push(`'${parentId}' in parents`);
  const q = encodeURIComponent(parts.join(" and "));
  const data = await drive(`/files?q=${q}&fields=files(id)&spaces=drive`);
  return data.files?.[0]?.id ?? null;
}

async function getOrCreateFolder(name: string, parentId: string | null): Promise<string> {
  const key = `${parentId ?? "root"}/${name}`;
  const hit = folderCache.get(key);
  if (hit) return hit;

  let id = await findOne(name, parentId, true);
  if (!id) {
    const created = await drive("/files?fields=id", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    id = created.id as string;
  }
  folderCache.set(key, id);
  return id;
}

/** Returns the folder id for Payslips/<month> (e.g. Payslips/2026-11), creating it if needed. */
export async function getMonthFolder(month: string): Promise<string> {
  const root = await getOrCreateFolder(ROOT_FOLDER_NAME, null);
  return getOrCreateFolder(month, root);
}

/** Returns the folder id for Payslips/<month>/<employee>, creating it if needed. */
export async function getEmployeeFolder(
  monthFolderId: string,
  employeeFolderName: string,
): Promise<string> {
  return getOrCreateFolder(employeeFolderName, monthFolderId);
}

/** Uploads a PDF into the folder. If a file with the same name exists there, it is replaced. */
export async function uploadPdf(folderId: string, fileName: string, pdf: Blob): Promise<string> {
  const existingId = await findOne(fileName, folderId, false);

  if (existingId) {
    const updated = await drive(
      `/files/${existingId}?uploadType=media&fields=id`,
      { method: "PATCH", headers: { "Content-Type": "application/pdf" }, body: pdf },
      true,
    );
    return updated.id as string;
  }

  const boundary = "payslip_boundary_" + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name: fileName, parents: [folderId], mimeType: "application/pdf" });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
    `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`,
    pdf,
    `\r\n--${boundary}--`,
  ]);
  const created = await drive(
    "/files?uploadType=multipart&fields=id",
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    },
    true,
  );
  return created.id as string;
}
