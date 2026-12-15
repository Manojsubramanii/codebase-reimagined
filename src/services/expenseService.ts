// src/services/expenseService.ts
// Manager can ADD and READ expenses. Nobody edits or deletes from the manager page.
import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";
// @ts-ignore -- the JavaScript Firebase module has no declaration file.
import { auth, db } from "@/lib/firebase";

export type ExpenseCategory =
  | "raw_material"
  | "repair"
  | "transport"
  | "fuel"
  | "electricity"
  | "rent"
  | "food"
  | "packing"
  | "maintenance"
  | "computer"
  | "others";

// Salary is NOT here on purpose: salary is handled by the owner.
export const EXPENSE_CATEGORIES: { key: ExpenseCategory; en: string; ta: string }[] = [
  { key: "raw_material", en: "Raw material", ta: "மூலப்பொருள்" },
  { key: "repair", en: "Repair", ta: "பழுது பார்த்தல்" },
  { key: "transport", en: "Transport", ta: "போக்குவரத்து" },
  { key: "fuel", en: "Fuel", ta: "எரிபொருள்" },
  { key: "electricity", en: "Electricity", ta: "மின்சாரம்" },
  { key: "rent", en: "Rent", ta: "வாடகை" },
  { key: "food", en: "Tea / Food", ta: "தேநீர் / உணவு" },
  { key: "packing", en: "Packing", ta: "பேக்கிங்" },
  { key: "maintenance", en: "Maintenance", ta: "பராமரிப்பு" },
  { key: "computer", en: "Computer", ta: "கணினி" },
  { key: "others", en: "Others", ta: "மற்றவை" },
];

export type ExpenseAccount = "cash" | "gpay_card";

export type Expense = {
  id: string;
  category: ExpenseCategory;
  amount: number;
  account: ExpenseAccount;
  note: string;
  paidTo: string; // who the money was paid to, e.g. "Suresh (designer)"; empty if not given
  date: string; // YYYY-MM-DD, set automatically at save time
  time: string; // HH:mm, set automatically at save time
  createdMs: number;
};

export type NewExpense = {
  category: ExpenseCategory;
  amount: number;
  account: ExpenseAccount;
  note: string;
  paidTo?: string;
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export async function addExpense(input: NewExpense): Promise<void> {
  const now = new Date(); // date and time are taken here, not typed by the manager
  await addDoc(collection(db, "expenses"), {
    category: input.category,
    amount: input.amount,
    account: input.account,
    note: input.note.trim(),
    paidTo: (input.paidTo ?? "").trim(),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    createdBy: auth.currentUser?.uid ?? null,
    createdAt: serverTimestamp(),
  });
}

// Latest expenses first. The owner page can read the same "expenses" collection.
export async function getExpenses(max = 500): Promise<Expense[]> {
  const snap = await getDocs(
    query(collection(db, "expenses"), orderBy("createdAt", "desc"), limit(max)),
  );
  return snap.docs.map((d) => {
    const v = d.data();
    return {
      id: d.id,
      category: v["category"] as ExpenseCategory,
      amount: Number(v["amount"] ?? 0),
      account: (v["account"] === "gpay_card" ? "gpay_card" : "cash") as ExpenseAccount,
      note: String(v["note"] ?? ""),
      paidTo: String(v["paidTo"] ?? ""),
      date: String(v["date"] ?? ""),
      time: String(v["time"] ?? ""),
      createdMs: v["createdAt"]?.toMillis?.() ?? 0,
    };
  });
}
