import { useEffect, useState } from "react";
import { collection, onSnapshot, type FirestoreError } from "firebase/firestore";
import { db } from "@/lib/firebase"; // adjust to wherever you export your Firestore instance

export function useCollection<T extends { id: string }>(name: string) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<FirestoreError | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, name),
      (snap) => {
        setData(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error(`Firestore "${name}":`, err);
        setError(err);
        setLoading(false);
      },
    );
    return unsub;
  }, [name]);

  return { data, loading, error };
}
