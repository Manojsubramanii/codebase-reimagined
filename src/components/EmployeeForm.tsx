import { useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmployeeAvatar } from "./EmployeeAvatar";
import {
  fieldsFor,
  SALARY_TYPES,
  type Employee,
  type SalarySettings,
  type SalaryType,
} from "@/lib/types";
import { mutate, uid } from "@/lib/db";
import { errorMessage, saveEmployee } from "@/services/employeeService";
import { addEmergencyAdvance, useEmergencies } from "@/services/emergencyService";
import { emergencyStatus, inr, thisMonth } from "@/lib/calc";

const money = (label: string) =>
  z.coerce
    .number({ invalid_type_error: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(10_000_000, `${label} is too large`);
const req = (label: string) => money(label).refine((n) => n > 0, `${label} is required`);

async function compressImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const max = 320;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-card border border-border p-4 md:p-6 shadow-card">
      <h2 className="text-lg font-semibold mb-4">{title}</h2>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}
function Field({
  label,
  error,
  children,
  full,
  hint,
}: {
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
  full?: boolean;
  hint?: string;
}) {
  return (
    <div className={full ? "md:col-span-2 space-y-1.5" : "space-y-1.5"}>
      <Label className="text-sm">{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function EmployeeForm({
  employee,
  settings,
  role,
  onSaved,
}: {
  employee?: Employee | undefined;
  settings?: SalarySettings | undefined;
  role?: string | undefined;
  onSaved: (id: string) => void;
}) {
  const editing = !!employee;
  const emg = useEmergencies();
  const existingAdv = employee ? emg.advances.filter((a) => a.employeeId === employee.id) : [];
  const activeAdv = existingAdv.find((a) => emergencyStatus(a, emg.repayments).outstanding > 0);

  const [f, setF] = useState({
    name: employee?.name ?? "",
    role: role ?? "",
    address: employee?.address ?? "",
    phone: employee?.phone ?? "",
    dob: employee?.dob ?? "",
    joiningDate: employee?.joiningDate ?? "",
    leavingDate: employee?.leavingDate ?? "",
    salaryType: (settings?.salaryType ?? "") as SalaryType | "",
    monthlyBase: settings?.monthlyBase?.toString() ?? "",
    pfApplicable: settings?.pfApplicable ?? false,
    pfAmount: settings?.pfAmount?.toString() ?? "",
    dailyRate: settings?.dailyRate?.toString() ?? "",
    weeklyRate: settings?.weeklyRate?.toString() ?? "",
    advanceLimit: settings?.advanceLimit?.toString() ?? "0",
    hasEmergency: false,
    emAmount: "",
    emMonthly: "",
    emDuration: "",
    emStart: thisMonth(),
  });
  const [photo, setPhoto] = useState<string | null>(employee?.photo ?? null);
  const [errors, setErrors] = useState<Partial<Record<keyof typeof f, string>>>({});
  const [confirm, setConfirm] = useState<null | (() => void)>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const ev =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(k)(e.target.value);
  const fields = f.salaryType ? fieldsFor(f.salaryType) : null;

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      return toast.error("Use a JPG, PNG or WEBP photo.");
    if (file.size > 5 * 1024 * 1024) return toast.error("Photo must be smaller than 5 MB.");
    try {
      setPhoto(await compressImage(file));
    } catch {
      toast.error("Could not read this photo.");
    }
    return undefined;
  }

  function validate() {
    const t = f.salaryType as SalaryType;
    const fl = t ? fieldsFor(t) : { monthly: false, daily: false, weekly: false };
    const schema = z.object({
      name: z.string().trim().min(2, "Enter employee name").max(100),
      role: z.string().trim().max(60, "Role is too long"),
      address: z.string().trim().max(300, "Address is too long"),
      phone: z
        .string()
        .trim()
        .regex(/^[0-9+\-\s]{10,15}$/, "Enter a valid phone number (10–15 digits)"),
      dob: z.string().optional(),
      joiningDate: z.string().min(1, "Joining date is required"),
      leavingDate: z.string().optional(),
      salaryType: z.enum(["A", "B", "C", "D", "E"], {
        errorMap: () => ({ message: "Select a salary type" }),
      }),
      monthlyBase: fl.monthly ? req("Monthly base salary") : z.any(),
      pfAmount: fl.monthly && f.pfApplicable ? req("PF amount") : z.any(),
      dailyRate: fl.daily ? req("Daily wage rate") : z.any(),
      weeklyRate: fl.weekly ? req("Weekly wage rate") : z.any(),
      advanceLimit: money("Advance limit"),
      emAmount: f.hasEmergency ? req("Emergency amount") : z.any(),
      emMonthly: f.hasEmergency ? req("Monthly repayment") : z.any(),
      emDuration: f.hasEmergency
        ? z.coerce.number().int("Use whole months").min(1, "Duration is required").max(120)
        : z.any(),
      emStart: f.hasEmergency ? z.string().regex(/^\d{4}-\d{2}$/, "Select start month") : z.any(),
    });
    const r = schema.safeParse(f);
    const errs: Partial<Record<keyof typeof f, string>> = {};
    if (!r.success)
      r.error.issues.forEach((i) => {
        const k = String(i.path[0]) as keyof typeof f;
        errs[k] ??= i.message;
      });
    const today = new Date().toISOString().slice(0, 10);
    if (f.dob && f.dob >= today) errs.dob = "Date of birth must be in the past";
    if (f.leavingDate && f.joiningDate && f.leavingDate < f.joiningDate)
      errs.leavingDate = "Leaving date cannot be earlier than joining date";
    if (fl.monthly && f.pfApplicable && Number(f.pfAmount) >= Number(f.monthlyBase))
      errs.pfAmount ??= "PF must be less than monthly salary";
    if (f.hasEmergency && Number(f.emMonthly) > Number(f.emAmount))
      errs.emMonthly ??= "Monthly repayment cannot exceed emergency amount";
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error("Please fix the highlighted fields.");
      return false;
    }
    return true;
  }

  async function save() {
    const now = new Date().toISOString();
    const id = employee?.id ?? uid();
    const t = f.salaryType as SalaryType;
    const fl = fieldsFor(t);
    const emp: Employee = {
      id,
      name: f.name.trim(),
      address: f.address.trim(),
      phone: f.phone.trim(),
      dob: f.dob,
      joiningDate: f.joiningDate,
      leavingDate: f.leavingDate || null,
      photo,
      createdAt: employee?.createdAt ?? now,
      updatedAt: now,
    };
    const sal: SalarySettings = {
      employeeId: id,
      salaryType: t,
      monthlyBase: fl.monthly ? Number(f.monthlyBase) : null,
      pfApplicable: fl.monthly && f.pfApplicable,
      pfAmount: fl.monthly && f.pfApplicable ? Number(f.pfAmount) : null,
      dailyRate: fl.daily ? Number(f.dailyRate) : null,
      weeklyRate: fl.weekly ? Number(f.weeklyRate) : null,
      advanceLimit: Number(f.advanceLimit) || 0,
      updatedAt: now,
    };
    setSaving(true);
    try {
      // Employee + salary go to Firebase
      await saveEmployee(emp, sal, f.role.trim());

      // Emergency advance goes to Firebase too
      if (f.hasEmergency) {
        await addEmergencyAdvance({
          employeeId: id,
          employeeName: emp.name,
          amount: Number(f.emAmount),
          monthlyRepayment: Number(f.emMonthly),
          durationMonths: Number(f.emDuration),
          startMonth: f.emStart,
          givenDate: new Date().toISOString().slice(0, 10),
          firstDeductionDate: `${f.emStart}-01`,
        });
      }

      // Activity log still uses local storage for now
      mutate(() => {}, {
        action: editing ? "Employee updated" : "Employee added",
        detail: `${emp.name} · ${SALARY_TYPES[t]}${f.hasEmergency ? ` · Emergency ${inr(Number(f.emAmount))}` : ""}`,
      });

      toast.success(editing ? "Employee details updated" : "Employee added");
      onSaved(id);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    if (editing) setConfirm(() => save);
    else void save();
  }

  const emRemaining = Number(f.emAmount) || 0;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Section title="Personal Details">
        <div className="md:col-span-2 flex items-center gap-4">
          <EmployeeAvatar name={f.name} photo={photo} className="size-20 text-xl" />
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onPhoto}
            />
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
              <Camera />
              {photo ? "Change Photo" : "Upload Photo"}
            </Button>
            {photo && (
              <Button type="button" variant="ghost" onClick={() => setPhoto(null)}>
                <Trash2 />
                Remove
              </Button>
            )}
            <p className="w-full text-xs text-muted-foreground">JPG, PNG or WEBP, up to 5 MB</p>
          </div>
        </div>
        <Field label="Employee Name *" error={errors.name}>
          <Input className="h-12" value={f.name} onChange={ev("name")} />
        </Field>
        <Field label="Phone Number *" error={errors.phone}>
          <Input
            className="h-12"
            type="tel"
            inputMode="tel"
            value={f.phone}
            onChange={ev("phone")}
          />
        </Field>
        <Field label="Address" error={errors.address} full>
          <Textarea rows={2} value={f.address} onChange={ev("address")} />
        </Field>
        <Field
          label="Role (job title)"
          error={errors.role}
          hint="Shown under the name for HR and the manager"
        >
          <Input className="h-12" value={f.role} onChange={ev("role")} placeholder="e.g. Cashier" />
        </Field>
        <Field label="Date of Birth" error={errors.dob}>
          <Input className="h-12" type="date" value={f.dob} onChange={ev("dob")} />
        </Field>
        <Field
          label="Joining Date *"
          error={errors.joiningDate}
          hint="Salary starts from this date"
        >
          <Input className="h-12" type="date" value={f.joiningDate} onChange={ev("joiningDate")} />
        </Field>
        <Field
          label="Leaving Date"
          error={errors.leavingDate}
          hint="Leave empty if still working. Salary stops after this date."
        >
          <Input
            className="h-12"
            type="date"
            value={f.leavingDate}
            min={f.joiningDate || undefined}
            onChange={ev("leavingDate")}
          />
        </Field>
      </Section>

      <Section title="Salary Details">
        <Field label="Salary Type *" error={errors.salaryType} full>
          <Select value={f.salaryType} onValueChange={(v) => set("salaryType")(v)}>
            <SelectTrigger className="h-12 w-full">
              <SelectValue placeholder="Select salary type" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SALARY_TYPES) as SalaryType[]).map((t) => (
                <SelectItem key={t} value={t} className="py-3">
                  {SALARY_TYPES[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {fields?.monthly && (
          <>
            <Field label="Monthly Base Salary (₹) *" error={errors.monthlyBase}>
              <Input
                className="h-12"
                type="number"
                inputMode="decimal"
                min={0}
                value={f.monthlyBase}
                onChange={ev("monthlyBase")}
              />
            </Field>
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-border px-3 h-12">
                <Label htmlFor="pf">PF applicable?</Label>
                <Switch id="pf" checked={f.pfApplicable} onCheckedChange={set("pfApplicable")} />
              </div>
              {f.pfApplicable && (
                <Field label="PF Amount per month (₹) *" error={errors.pfAmount}>
                  <Input
                    className="h-12"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={f.pfAmount}
                    onChange={ev("pfAmount")}
                  />
                </Field>
              )}
            </div>
          </>
        )}
        {fields?.daily && (
          <Field label="Daily Wage Rate (₹) *" error={errors.dailyRate}>
            <Input
              className="h-12"
              type="number"
              inputMode="decimal"
              min={0}
              value={f.dailyRate}
              onChange={ev("dailyRate")}
            />
          </Field>
        )}
        {fields?.weekly && (
          <Field label="Weekly Wage Rate (₹) *" error={errors.weeklyRate}>
            <Input
              className="h-12"
              type="number"
              inputMode="decimal"
              min={0}
              value={f.weeklyRate}
              onChange={ev("weeklyRate")}
            />
          </Field>
        )}
        <Field
          label="Previous Amount / Advance Limit (₹)"
          error={errors.advanceLimit}
          hint="Maximum advance this employee can take"
        >
          <Input
            className="h-12"
            type="number"
            inputMode="decimal"
            min={0}
            value={f.advanceLimit}
            onChange={ev("advanceLimit")}
          />
        </Field>
      </Section>

      <section className="rounded-xl bg-card border border-border p-4 md:p-6 shadow-card space-y-4">
        <h2 className="text-lg font-semibold">Emergency Repayment</h2>
        {activeAdv ? (
          <p className="text-sm rounded-lg bg-warning-soft p-3">
            This employee has an active emergency repayment (
            {inr(emergencyStatus(activeAdv, emg.repayments).outstanding)} outstanding). A new one
            can be added after it is completed.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-3">
              <Label htmlFor="em" className="leading-snug">
                Does this employee have an Emergency Repayment?
              </Label>
              <div className="flex items-center gap-2 text-sm">
                <span>{f.hasEmergency ? "Yes" : "No"}</span>
                <Switch id="em" checked={f.hasEmergency} onCheckedChange={set("hasEmergency")} />
              </div>
            </div>
            {f.hasEmergency && (
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Emergency Amount (₹) *" error={errors.emAmount}>
                  <Input
                    className="h-12"
                    type="number"
                    inputMode="decimal"
                    value={f.emAmount}
                    onChange={ev("emAmount")}
                  />
                </Field>
                <Field label="Monthly Repayment (₹) *" error={errors.emMonthly}>
                  <Input
                    className="h-12"
                    type="number"
                    inputMode="decimal"
                    value={f.emMonthly}
                    onChange={ev("emMonthly")}
                  />
                </Field>
                <Field label="Repayment Duration (months) *" error={errors.emDuration}>
                  <Input
                    className="h-12"
                    type="number"
                    inputMode="numeric"
                    value={f.emDuration}
                    onChange={ev("emDuration")}
                  />
                </Field>
                <Field label="Start Month *" error={errors.emStart}>
                  <Input className="h-12" type="month" value={f.emStart} onChange={ev("emStart")} />
                </Field>
                <div className="md:col-span-2 grid grid-cols-2 gap-3 rounded-lg bg-muted p-3 text-sm">
                  <div>
                    <div className="text-muted-foreground">Remaining Balance</div>
                    <div className="font-semibold">{inr(emRemaining)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Status</div>
                    <div className="font-semibold">{emRemaining > 0 ? "Active" : "—"}</div>
                  </div>
                  {Number(f.emMonthly) > 0 &&
                    Number(f.emDuration) > 0 &&
                    Number(f.emMonthly) * Number(f.emDuration) < emRemaining && (
                      <p className="col-span-2 text-xs text-destructive">
                        Monthly repayment × duration (
                        {inr(Number(f.emMonthly) * Number(f.emDuration))}) is less than the amount.
                        Remaining balance will continue after the duration.
                      </p>
                    )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <div className="sticky bottom-20 md:bottom-0 z-10 -mx-4 md:mx-0 px-4 py-3 bg-background/95 backdrop-blur border-t border-border md:border-0 md:bg-transparent">
        <Button
          type="submit"
          size="lg"
          disabled={saving}
          className="w-full md:w-auto h-12 text-base px-8"
        >
          {saving ? "Saving..." : editing ? "Save Changes" : "Add Employee"}
        </Button>
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save changes to {f.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Salary and date changes affect future payroll. Published payroll will not be changed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirm?.();
                setConfirm(null);
              }}
            >
              Yes, Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
