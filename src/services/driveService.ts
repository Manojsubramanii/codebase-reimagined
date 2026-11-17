import { getAuth, GoogleAuthProvider, linkWithPopup, reauthenticateWithPopup } from "firebase/auth";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ROOT_FOLDER_NAME = "Payslips";
const FOLDER_MIME = "application/vnd.google-apps.folder";

let cached: { token: string; expires: number } | null = null;
const folderCache = new Map<string, string>(); // "parentId/name" -> folderId

/**
 * Opens the Google permission popup (if needed) and returns a Drive access token.
 * Must be called directly from a click, or the browser will block the popup.
 */
export async function getDriveToken(): Promise<string> {
  if (cached && cached.expires > Date.now()) return cached.token;

  const auth = getAuth();
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");

  const provider = new GoogleAuthProvider();
  provider.addScope(SCOPE);

  // Reauthenticate (or link Google) so the logged-in user does NOT change.
  const hasGoogle = user.providerData.some((p) => p.providerId === "google.com");
  const result = hasGoogle
    ? await reauthenticateWithPopup(user, provider)
    : await linkWithPopup(user, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) throw new Error("Google did not return an access token.");

  // Tokens last about 1 hour; refresh a little early.
  cached = { token, expires: Date.now() + 50 * 60 * 1000 };
  return token;
}

async function drive(path: string, init: RequestInit = {}, upload = false) {
  const token = await getDriveToken();
  const base = upload ? "https://www.googleapis.com/upload/drive/v3" : "https://www.googleapis.com/drive/v3";
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401) cached = null; // force a new token next time
  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`);
  return res.json();
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function findOne(name: string, parentId: string | null, folder: boolean): Promise<string | null> {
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
      headers: { "Content-Type": "application/json" },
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
    { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body },
    true,
  );
  return created.id as string;
}