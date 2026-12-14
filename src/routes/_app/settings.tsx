import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type Timestamp,
} from "firebase/firestore";
import { PageHeader } from "@/components/AppShell";
import { Field, Panel, downloadFile, pageHead } from "@/components/ui-bits";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/firebase";
import { logAudit } from "@/lib/audit";
import { todayISO } from "@/lib/calc";
import { getAuth } from "firebase/auth";

export const Route = createFileRoute("/_app/settings")({
  head: pageHead("Settings", "Business details, backup and activity log for Maayon HR."),
  component: SettingsPage,
});

type Business = { name: string; address: string; phone: string };
type Log = {
  id: string;
  action: string;
  detail?: string;
  userName?: string;
  createdAt?: Timestamp | null;
};

const EMPTY_BIZ: Business = { name: "", address: "", phone: "" };

// users and auditLogs are left out on purpose: roles must not be restorable, and logs are append-only
const BACKUP_COLLECTIONS = [
  "employees",
  "attendance",
  "wages",
  "advances",
  "emergencyAdvances",
  "emergencyRepayments",
  "payroll",
  "settings",
];

async function fetchBiz(): Promise<Business | null> {
  const s = await getDoc(doc(db, "settings", "business"));
  return s.exists() ? { ...EMPTY_BIZ, ...(s.data() as Partial<Business>) } : null;
}

function SettingsPage() {
  const [role, setRole] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const isOwner = role === "owner";

  useEffect(() => {
    let active = true;
    getDoc(doc(db, "users", getAuth().currentUser?.uid ?? ""))
      .then((profile) => {
        if (active) setRole(profile.exists() ? String(profile.data()["role"] ?? "") : null);
      })
      .catch((e) => console.error("User profile load failed", e))
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const [biz, setBiz] = useState<Business>(EMPTY_BIZ);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const [logsError, setLogsError] = useState(false);

  // Load business details once
  useEffect(() => {
    fetchBiz()
      .then((b) => b && setBiz(b))
      .catch((e) => console.error("Business load failed", e));
  }, []);

  // Live activity log (owner only, matching the rules)
  useEffect(() => {
    if (!ready || !isOwner) return;
    const q = query(collection(db, "auditLogs"), orderBy("createdAt", "desc"), limit(50));
    return onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Log));
        setLogsError(false);
      },
      (err) => {
        console.error("Audit log:", err);
        setLogsError(true);
      },
    );
  }, [ready, isOwner]);

  const saveBiz = async () => {
    setBusy(true);
    try {
      await setDoc(doc(db, "settings", "business"), biz);
      void logAudit("Business details updated", biz.name);
      toast.success("Saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const backup = async () => {
    setBusy(true);
    try {
      const out: Record<string, unknown[]> = {};
      for (const name of BACKUP_COLLECTIONS) {
        const snap = await getDocs(collection(db, name));
        out[name] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      }
      const payload = { version: 1, exportedAt: new Date().toISOString(), collections: out };
      downloadFile(
        `maayon-backup-${todayISO()}.json`,
        JSON.stringify(payload, null, 2),
        "application/json",
      );
      void logAudit("Backup downloaded");
      toast.success("Backup downloaded.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    if (
      !confirm(
        "This writes every record in the backup into the cloud database, overwriting records with the same ID. Records that are not in the backup are kept. Continue?",
      )
    )
      return;
    setBusy(true);
    try {
      const cols = JSON.parse(await f.text())?.collections;
      if (!cols || typeof cols !== "object")
        throw new Error("This doesn't look like a Maayon backup file.");

      let count = 0,
        pending = 0;
      let batch = writeBatch(db);
      for (const name of BACKUP_COLLECTIONS) {
        const docs = (Array.isArray(cols[name]) ? cols[name] : []) as Array<
          Record<string, unknown> & { id?: string }
        >;
        for (const { id, ...data } of docs) {
          if (!id) continue;
          batch.set(doc(db, name, String(id)), data);
          count++;
          if (++pending === 400) {
            await batch.commit();
            batch = writeBatch(db);
            pending = 0;
          } // Firestore limit is 500 per batch
        }
      }
      if (pending) await batch.commit();

      const b = await fetchBiz();
      if (b) setBiz(b);
      void logAudit("Backup restored", `${count} records`);
      toast.success(`Backup restored (${count} records).`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!ready) return <p className="py-8 text-center text-muted-foreground">Loading…</p>;

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Business details">
          <div className="space-y-3">
            <Field label="Name">
              <Input
                value={biz.name}
                disabled={!isOwner}
                onChange={(e) => setBiz({ ...biz, name: e.target.value })}
                className="h-12"
              />
            </Field>
            <Field label="Address">
              <Input
                value={biz.address}
                disabled={!isOwner}
                onChange={(e) => setBiz({ ...biz, address: e.target.value })}
                className="h-12"
              />
            </Field>
            <Field label="Phone">
              <Input
                type="tel"
                value={biz.phone}
                disabled={!isOwner}
                onChange={(e) => setBiz({ ...biz, phone: e.target.value })}
                className="h-12"
              />
            </Field>
            {isOwner ? (
              <Button className="h-12 w-full" onClick={saveBiz} disabled={busy}>
                Save
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Only the owner can change business details.
              </p>
            )}
          </div>
        </Panel>

        {isOwner && (
          <Panel title="Backup">
            <p className="text-sm text-muted-foreground">
              Your data is saved in the cloud and shared across devices. Still, download a copy now
              and then and keep it safe.
            </p>
            <Button className="mt-3 h-12 w-full" onClick={backup} disabled={busy}>
              {busy ? "Working…" : "Download backup"}
            </Button>
            <label
              className={`mt-2 flex h-12 w-full items-center justify-center rounded-md border border-border text-sm font-medium ${busy ? "opacity-50" : "cursor-pointer"}`}
            >
              Restore from backup
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  restore(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </Panel>
        )}
      </div>

      <Panel title="Recent activity" className="mt-4">
        {!isOwner ? (
          <p className="text-sm text-muted-foreground">
            The activity log is visible to the owner only.
          </p>
        ) : logsError ? (
          <p className="text-sm text-muted-foreground">Couldn't load the activity log.</p>
        ) : (
          <div className="divide-y divide-border">
            {logs.map((l) => (
              <div key={l.id} className="py-2 text-sm">
                <div className="font-medium">{l.action}</div>
                <div className="text-xs text-muted-foreground">
                  {[
                    l.detail,
                    l.userName ?? "—",
                    l.createdAt ? l.createdAt.toDate().toLocaleString("en-IN") : "just now",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
            ))}
            {logs.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
          </div>
        )}
      </Panel>
    </>
  );
}
