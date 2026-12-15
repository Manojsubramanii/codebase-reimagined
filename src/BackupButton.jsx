import { useEffect, useState } from "react";
import { db } from "./firebase"; // CHANGE THIS: the file in your app that exports your Firestore "db"
import { runBackup, getCutoff } from "./backupLogic";

// ============================ SETTINGS (edit these) ============================
const BACKUP_CONFIG = {
  // Collections to back up.
  // dateField = the field that holds the date (Timestamp, text or number all work).
  // Use dateField: null for collections that must only be backed up, never deleted (users, products...).
  collections: [
    { name: "orders", dateField: "createdAt" },
    { name: "messages", dateField: "createdAt" },
    // { name: 'users', dateField: null },
  ],

  // 1 = keep the current month + the previous full month.
  // Click in November -> keeps October + November.  Click in December -> keeps November + December.
  keepPreviousMonths: 1,

  // Only needed if you store dates as text like 31/12/2026 (day first) or 12/31/2026 (month first).
  // Set to 'DMY' or 'MDY'. Leave null if you do not use such dates (then they are kept, never deleted).
  slashDates: null,
};
// ===============================================================================

const buttonStyle = (color, disabled) => ({
  padding: "12px 18px",
  fontSize: 15,
  border: 0,
  borderRadius: 8,
  color: "#fff",
  background: color,
  marginRight: 8,
  cursor: disabled ? "not-allowed" : "pointer",
  opacity: disabled ? 0.5 : 1,
});

export default function BackupButton() {
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState([]);
  const supported = typeof window !== "undefined" && "showDirectoryPicker" in window;
  const cutoff = getCutoff(BACKUP_CONFIG.keepPreviousMonths);

  const log = (message) => setLines((previous) => [...previous, message]);

  // Warn if the owner tries to close the tab while a backup is running.
  useEffect(() => {
    if (!busy) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function start(mode) {
    // The browser only allows choosing a folder right after a click, so this comes first.
    let parentDir;
    try {
      parentDir = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (error) {
      return; // folder choice was cancelled
    }

    if (
      mode === "clean" &&
      !window.confirm(
        'The backup will be saved inside "' +
          parentDir.name +
          '". Then data older than ' +
          cutoff.toLocaleDateString() +
          " will be PERMANENTLY deleted from Firebase. Continue?",
      )
    ) {
      return;
    }

    setBusy(true);
    setLines([]);
    try {
      await runBackup({ db, parentDir, mode, config: BACKUP_CONFIG, log });
    } catch (error) {
      log("ERROR: " + (error && error.message ? error.message : String(error)));
    }
    setBusy(false);
  }

  return (
    <div style={{ border: "1px solid #ddd", borderRadius: 10, padding: 16, maxWidth: 720 }}>
      <h3 style={{ marginTop: 0 }}>Backup</h3>
      <p style={{ color: "#555", fontSize: 14 }}>
        Saves all your data to a folder on this computer, then deletes data older than{" "}
        <b>{cutoff.toLocaleDateString()}</b> (the previous month and the current month are kept).
      </p>

      {!supported && (
        <p style={{ color: "#b00020", fontSize: 14 }}>
          Saving to a folder needs Chrome or Edge on a computer. Please open this page there.
        </p>
      )}

      <button
        disabled={busy || !supported}
        onClick={() => start("clean")}
        style={buttonStyle("#c0392b", busy || !supported)}
      >
        Backup + delete old data
      </button>
      <button
        disabled={busy || !supported}
        onClick={() => start("backup")}
        style={buttonStyle("#2d6cdf", busy || !supported)}
      >
        Backup only (safe)
      </button>

      {busy && <p style={{ fontSize: 14 }}>Working... please keep this tab open.</p>}

      {lines.length > 0 && (
        <pre
          style={{
            background: "#111",
            color: "#9f9",
            padding: 12,
            borderRadius: 8,
            maxHeight: 360,
            overflow: "auto",
            whiteSpace: "pre-wrap",
            fontSize: 13,
          }}
        >
          {lines.join("\n")}
        </pre>
      )}
    </div>
  );
}
