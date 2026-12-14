import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Check,
  Download,
  History,
  MessageCircle,
  Pencil,
  RefreshCw,
  Save,
  Send,
} from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/calc";
import { formatCompactInr, type WeekSummary } from "./payrollTypes";

type Props = {
  summaries: WeekSummary[];
  busy: string;
  ready: boolean;
  hasEmployees: boolean;
  anyUnsaved: boolean;
  message: string;
  onMessageChange: (val: string) => void;
  includeDetails: boolean;
  onIncludeDetailsChange: (val: boolean) => void;
  onFetchPayroll: () => void;
  onSaveRecords: () => void;
  onOpenWhatsApp: () => void;
  onExportExcel: () => void;
};

const BAR_COLORS: Record<WeekSummary["status"], string> = {
  paid: "#16A34A",
  pending: "#D97706",
  not_started: "#94A3B8",
};

export function PayrollBottomRow({
  summaries,
  busy,
  ready,
  hasEmployees,
  anyUnsaved,
  message,
  onMessageChange,
  includeDetails,
  onIncludeDetailsChange,
  onFetchPayroll,
  onSaveRecords,
  onOpenWhatsApp,
  onExportExcel,
}: Props) {
  const [editingMsg, setEditingMsg] = useState(false);
  const isBusy = busy !== "";

  const chartData = summaries.map((w) => ({
    name: w.label,
    total: w.total,
    label: formatCompactInr(w.total),
    status: w.status,
  }));

  return (
    <section className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Quick Actions */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-card lg:col-span-4 flex flex-col justify-between">
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Download className="size-4 text-primary" />
            <h3 className="text-base font-bold text-primary">Quick Actions</h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              className="h-10 justify-start bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium"
              disabled={!ready || isBusy}
              onClick={onFetchPayroll}
            >
              <RefreshCw className={busy === "fetch" ? "animate-spin" : ""} />
              Fetch Payroll
            </Button>

            <Button
              type="button"
              className="h-10 justify-start bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium"
              disabled={!ready || !hasEmployees || isBusy}
              onClick={onSaveRecords}
            >
              <Save />
              {busy === "all"
                ? "Saving…"
                : busy === "drive"
                  ? "Backing up…"
                  : anyUnsaved
                    ? "Save Records"
                    : "Save & Backup"}
            </Button>

            <Button
              type="button"
              className="h-10 justify-start bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-medium"
              disabled={!ready || !hasEmployees}
              onClick={onOpenWhatsApp}
            >
              <MessageCircle />
              WhatsApp All
            </Button>

            <Button
              type="button"
              className="h-10 justify-start bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium"
              disabled={!ready || !hasEmployees}
              onClick={onExportExcel}
            >
              <Download />
              Export Excel
            </Button>
          </div>
        </div>

        <Button
          asChild
          variant="outline"
          className="mt-3 h-10 w-full justify-center text-xs font-semibold"
        >
          <Link to="/history">
            <History />
            Payment History
          </Link>
        </Button>
      </div>

      {/* WhatsApp Communication */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-card lg:col-span-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-600 text-white">
              <MessageCircle className="size-3.5" />
            </span>
            <h3 className="text-base font-bold text-primary">WhatsApp Communication</h3>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Send payroll details to all employees via WhatsApp
          </p>

          <div className="relative mt-3 rounded-lg border border-border bg-muted/40 p-3">
            {editingMsg ? (
              <div className="space-y-2">
                <Textarea
                  value={message}
                  onChange={(e) => onMessageChange(e.target.value)}
                  rows={3}
                  className="bg-card text-xs leading-relaxed"
                  aria-label="WhatsApp message template"
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => setEditingMsg(false)}
                  >
                    <Check className="size-3.5" />
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-end justify-between gap-2">
                <p className="whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {message}
                </p>
                <button
                  type="button"
                  onClick={() => setEditingMsg(true)}
                  title="Edit message template"
                  aria-label="Edit message template"
                  className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-card hover:text-primary"
                >
                  <Pencil className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="include-payment-details"
            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none"
          >
            <Checkbox
              id="include-payment-details"
              checked={includeDetails}
              onCheckedChange={(v) => onIncludeDetailsChange(v === true)}
            />
            Include Payment Details
          </label>

          <Button
            type="button"
            size="sm"
            className="h-9 bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-semibold"
            disabled={!ready || !hasEmployees}
            onClick={onOpenWhatsApp}
          >
            <Send className="size-3.5" />
            Send to All
          </Button>
        </div>
      </div>

      {/* Payroll Overview Chart */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-card lg:col-span-4 flex flex-col">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-primary" />
            <h3 className="text-base font-bold text-primary">Payroll Overview</h3>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-emerald-600" />
              Paid
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-amber-500" />
              Pending
            </span>
          </div>
        </div>

        <div className="h-[175px] w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "#475569" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => formatCompactInr(Number(v))}
                tick={{ fontSize: 11, fill: "#64748B" }}
                width={52}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "rgba(0,0,0,0.04)" }}
                formatter={(value) => [inr(Number(value ?? 0)), "Total"]}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #E2E8F0",
                  fontSize: "12px",
                }}
              />
              <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={42}>
                <LabelList
                  dataKey="label"
                  position="top"
                  style={{ fontSize: 11, fontWeight: 600, fill: "#1E293B" }}
                />
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={BAR_COLORS[entry.status]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
