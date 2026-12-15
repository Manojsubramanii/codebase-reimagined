// backupLogic.js
// Backup + clean logic that runs inside your React site, in the owner's browser.
// It reads your collections, saves the files into a folder on the owner's computer,
// checks the saved files, and only then deletes old documents.
// No admin key is needed. Firestore security rules decide who is allowed to do this.

import {
  collection,
  query,
  orderBy,
  documentId,
  limit,
  startAfter,
  getDocs,
  writeBatch,
  doc,
  Timestamp,
  GeoPoint,
  DocumentReference,
  Bytes,
} from "firebase/firestore";

const PAGE_SIZE = 1000; // documents read per request
const DELETE_BATCH = 400; // documents deleted per request (Firestore allows at most 500)

// First day (00:00, local time) of the month that is `prevMonths` before the current month.
export function getCutoff(prevMonths) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() - prevMonths, 1, 0, 0, 0, 0);
}

// Turns whatever is stored in the date field into a JavaScript Date.
// Returns null when the value is not clearly a date (such documents are never deleted).
export function parseDate(v, slashDates) {
  if (v === null || v === undefined) return null;
  if (typeof v.toDate === "function") return v.toDate(); // Firestore Timestamp
  if (v instanceof Date) return isNaN(v) ? null : v;

  if (typeof v === "string") {
    const s = v.trim();
    // number saved as text, like "1731300000000"
    if (/^\d{9,13}$/.test(s)) return parseDate(Number(s), slashDates);
    // ISO text, like 2026-11-11 or 2026-11-11T10:30:00.000Z
    if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s)) {
      const d = new Date(s.replace(" ", "T"));
      return isNaN(d) ? null : d;
    }
    // 31/12/2026 style text (only if slashDates is set to 'DMY' or 'MDY')
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[\s,T].*)?$/);
    if (m && slashDates) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const year = Number(m[3]);
      const day = slashDates === "DMY" ? a : b;
      const month = slashDates === "DMY" ? b : a;
      const d = new Date(year, month - 1, day);
      return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day
        ? d
        : null;
    }
    return null;
  }

  if (typeof v === "number") {
    if (v >= 1e11 && v < 1e14) return new Date(v); // milliseconds
    if (v >= 1e9 && v < 1e11) return new Date(v * 1000); // seconds
    return null;
  }

  if (typeof v === "object") {
    // a Timestamp that was saved as a plain map: { seconds, nanoseconds }
    const sec = v.seconds !== undefined ? v.seconds : v._seconds;
    if (typeof sec === "number" && sec >= 1e9 && sec < 1e11) return new Date(sec * 1000);
  }
  return null;
}

// Convert Firestore special types into plain JSON.
function serialize(v) {
  if (v === null || typeof v !== "object") return v === undefined ? null : v;
  if (v instanceof Timestamp) return { __timestamp: v.toDate().toISOString() };
  if (v instanceof GeoPoint) return { __geopoint: [v.latitude, v.longitude] };
  if (v instanceof DocumentReference) return { __ref: v.path };
  if (v instanceof Bytes) return { __bytes: v.toBase64() };
  if (Array.isArray(v)) return v.map(serialize);
  const o = {};
  for (const [k, x] of Object.entries(v)) o[k] = serialize(x);
  return o;
}

function csvValue(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return v.__timestamp ? v.__timestamp : JSON.stringify(v);
  return v;
}
function csvCell(v) {
  const s = String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// A file writer that saves straight into the chosen folder (small writes are grouped for speed).
async function openWriter(dir, name) {
  const handle = await dir.getFileHandle(name, { create: true });
  const stream = await handle.createWritable();
  let buf = "";
  return {
    async write(text) {
      buf += text;
      if (buf.length > 1000000) {
        const out = buf;
        buf = "";
        await stream.write(out);
      }
    },
    async close() {
      if (buf) {
        const out = buf;
        buf = "";
        await stream.write(out);
      }
      await stream.close();
    },
  };
}

// Reads a saved file back from the folder, one line at a time.
async function* readLines(dir, name) {
  const file = await (await dir.getFileHandle(name)).getFile();
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let tail = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parts = (tail + value).split("\n");
    tail = parts.pop();
    for (const p of parts) if (p) yield p;
  }
  if (tail) yield tail;
}

function folderName() {
  const pad = (n) => String(n).padStart(2, "0");
  const t = new Date();
  return (
    "backup-" +
    t.getFullYear() +
    "-" +
    pad(t.getMonth() + 1) +
    "-" +
    pad(t.getDate()) +
    "_" +
    pad(t.getHours()) +
    "-" +
    pad(t.getMinutes()) +
    "-" +
    pad(t.getSeconds())
  );
}

// Saves <name>.jsonl (full data, for restoring) and <name>.csv (for Excel).
// While reading it also works out which documents are older than the cutoff and saves their IDs in
// <name>.to-delete.jsonl, so only documents that are inside the backup can ever be deleted.
async function backupCollection(db, c, dir, cutoff, slashDates, log) {
  const name = c.name;
  const jsonl = await openWriter(dir, name + ".jsonl");
  const deleteList = c.dateField ? await openWriter(dir, name + ".to-delete.jsonl") : null;
  const cols = new Set();
  const samples = [];
  let count = 0;
  let oldCount = 0;
  let kept = 0;
  let unreadable = 0;
  let last = null;

  // Pass 1: Firestore -> JSONL, one page at a time
  for (;;) {
    const constraints = [orderBy(documentId())];
    if (last) constraints.push(startAfter(last));
    constraints.push(limit(PAGE_SIZE));
    const snap = await getDocs(query(collection(db, name), ...constraints));

    for (const d of snap.docs) {
      const data = d.data();
      for (const k of Object.keys(data)) cols.add(k);
      await jsonl.write(JSON.stringify({ _id: d.id, data: serialize(data) }) + "\n");
      count++;

      if (c.dateField) {
        const raw = d.get(c.dateField);
        const date = parseDate(raw, slashDates);
        if (!date) {
          unreadable++;
          if (samples.length < 5) {
            const text = (
              raw === undefined ? "(field missing)" : JSON.stringify(serialize(raw))
            ).slice(0, 60);
            if (!samples.includes(text)) samples.push(text);
          }
        } else if (date < cutoff) {
          oldCount++;
          await deleteList.write(JSON.stringify(d.id) + "\n");
        } else {
          kept++;
        }
      }
    }

    if (snap.docs.length === PAGE_SIZE) log("  " + name + ": " + count + " documents read...");
    if (snap.docs.length < PAGE_SIZE) break;
    last = snap.docs[snap.docs.length - 1];
  }
  await jsonl.close();
  if (deleteList) await deleteList.close();

  // Pass 2: read the saved JSONL back, check it, and write the CSV (with a BOM so Excel shows Tamil etc. correctly)
  const colList = [...cols];
  const csv = await openWriter(dir, name + ".csv");
  await csv.write("﻿" + ["_id", ...colList].map(csvCell).join(",") + "\n");
  let lines = 0;
  for await (const line of readLines(dir, name + ".jsonl")) {
    lines++;
    const rec = JSON.parse(line);
    await csv.write(
      [rec._id, ...colList.map((k) => csvValue(rec.data[k]))].map(csvCell).join(",") + "\n",
    );
  }
  await csv.close();
  if (lines !== count) {
    throw new Error(
      'Backup check failed for "' +
        name +
        '": read ' +
        count +
        " documents but the saved file has " +
        lines +
        ".",
    );
  }
  if (deleteList) {
    let listed = 0;
    for await (const line of readLines(dir, name + ".to-delete.jsonl")) listed += line ? 1 : 0;
    if (listed !== oldCount) {
      throw new Error(
        'Check failed for "' +
          name +
          '": delete list has ' +
          listed +
          " entries, expected " +
          oldCount +
          ".",
      );
    }
  }

  const files = [name + ".jsonl", name + ".csv"];
  if (c.dateField) files.push(name + ".to-delete.jsonl");
  return { count, oldCount, kept, unreadable, samples, files };
}

// Deletes the documents listed in <name>.to-delete.jsonl (all of them are already in the backup).
async function deleteOld(db, name, dir, progress, log) {
  let batch = writeBatch(db);
  let inBatch = 0;
  for await (const line of readLines(dir, name + ".to-delete.jsonl")) {
    batch.delete(doc(db, name, JSON.parse(line)));
    inBatch++;
    if (inBatch === DELETE_BATCH) {
      await batch.commit();
      progress.deleted += inBatch;
      inBatch = 0;
      batch = writeBatch(db);
      log("  " + name + ": " + progress.deleted + " deleted so far...");
    }
  }
  if (inBatch) {
    await batch.commit();
    progress.deleted += inBatch;
  }
}

// parentDir = the folder the owner picked (from window.showDirectoryPicker).
// mode: 'backup' = save only, 'clean' = save, check, then delete old documents.
export async function runBackup({ db, parentDir, mode, config, log }) {
  const cutoff = getCutoff(config.keepPreviousMonths);
  const dirName = folderName();
  const manifest = {
    createdAt: new Date().toISOString(),
    mode,
    cutoff: cutoff.toISOString(),
    collections: {},
  };
  let dir = null;
  let deleting = false;

  const saveManifest = async () => {
    const w = await openWriter(dir, "manifest.json");
    await w.write(JSON.stringify(manifest, null, 2));
    await w.close();
  };

  try {
    dir = await parentDir.getDirectoryHandle(dirName, { create: true });
    log("Saving backup in folder: " + dirName);

    // Step 1: back up EVERYTHING first. If anything fails, we stop before deleting anything.
    for (const c of config.collections) {
      log('Backing up "' + c.name + '"...');
      const r = await backupCollection(db, c, dir, cutoff, config.slashDates || null, log);
      manifest.collections[c.name] = {
        backedUp: r.count,
        olderThanCutoff: c.dateField ? r.oldCount : null,
        keptRecent: c.dateField ? r.kept : null,
        unreadableDate: c.dateField ? r.unreadable : null,
        deleted: 0,
        files: r.files,
      };
      log("  " + c.name + ": " + r.count + " documents saved and verified");
      if (c.dateField) {
        log(
          "    " +
            r.oldCount +
            " older than " +
            cutoff.toLocaleDateString() +
            " (can be deleted), " +
            r.kept +
            " recent (kept)",
        );
        if (r.unreadable) {
          log(
            "    " +
              r.unreadable +
              " have a missing or unreadable date (kept, never deleted). Examples: " +
              r.samples.join(" | "),
          );
        }
      }
    }
    await saveManifest();

    if (mode !== "clean") {
      log("Backup finished. Nothing was deleted.");
      return { ok: true, dirName, manifest };
    }

    // Step 2: delete only documents that are clearly older than the cutoff.
    deleting = true;
    log("Deleting documents older than " + cutoff.toLocaleDateString() + "...");
    for (const c of config.collections) {
      if (!c.dateField) {
        log("  " + c.name + ": skipped (no dateField, backup only)");
        continue;
      }
      const entry = manifest.collections[c.name];
      if (!entry.olderThanCutoff) {
        log("  " + c.name + ": nothing to delete");
        continue;
      }
      const progress = { deleted: 0 };
      try {
        await deleteOld(db, c.name, dir, progress, log);
      } finally {
        entry.deleted = progress.deleted;
      }
      log("  " + c.name + ": " + progress.deleted + " deleted");
      await saveManifest();
    }
    log("All done. Copy the backup folder to a safe place (Google Drive / external drive).");
    return { ok: true, dirName, manifest };
  } catch (e) {
    log("ERROR: " + (e && e.message ? e.message : String(e)));
    log(
      deleting
        ? "Stopped part-way through deleting. Your backup is safe. Click the button again to finish."
        : "Stopped. Nothing was deleted.",
    );
    try {
      if (dir) await saveManifest();
    } catch (ignored) {
      // the folder itself may be the problem; nothing more to do
    }
    return { ok: false, dirName, manifest };
  }
}
