import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Wallet,
  HandCoins,
  LifeBuoy,
  Receipt,
  History,
  BarChart3,
  Settings,
  Menu,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserPlus,
  IndianRupee,
  UserCheck,
  Briefcase,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import logo from "@/assets/Group-3.png";
import { cn } from "@/lib/utils";
import { currentUser, signOut, useDB } from "@/lib/db";

type Item = { label: string; icon: typeof Users; to?: string };
const NAV: Item[] = [
  { label: "Dashboard", icon: LayoutDashboard, to: "/dashboard" },
  { label: "Employees", icon: Users, to: "/employees" },
  { label: "Mark Attendance", icon: CalendarCheck, to: "/mark-attendance" },

  { label: "Wage Management", icon: Wallet, to: "/wages" },
  { label: "Advance Management", icon: HandCoins, to: "/advances" },
  { label: "Emergency Repayments", icon: LifeBuoy, to: "/emergency" },
  { label: "Monthly Payroll", icon: Receipt, to: "/payroll" },
  { label: "Payment History", icon: History, to: "/history" },
  { label: "Reports", icon: BarChart3, to: "/reports" },
  { label: "Finance Reports", icon: IndianRupee, to: "/OwnerExpenses" },
  { label: "Settings", icon: Settings, to: "/settings" },
  { label: "HR Portal", icon: UserCheck, to: "/hr" },
  { label: "Manager Portal", icon: Briefcase, to: "/manager" },
];

function NavList({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((n) => {
        const Icon = n.icon;
        if (!n.to)
          return (
            <div
              key={n.label}
              aria-disabled
              title={`${n.label} – coming in the next step`}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-muted-foreground cursor-not-allowed"
            >
              <Icon className="size-5 shrink-0" />
              {!collapsed && <span className="flex-1 text-sm">{n.label}</span>}
              {!collapsed && (
                <span className="text-[11px] rounded-full bg-muted px-2 py-0.5">Soon</span>
              )}
            </div>
          );
        const active = path.startsWith(n.to);
        return (
          <Link
            key={n.label}
            to={n.to}
            onClick={onNavigate}
            title={collapsed ? n.label : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-primary text-sidebar-primary-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-5 shrink-0" />
            {!collapsed && n.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ small }: { small?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <img
        src={logo}
        alt=""
        className={cn("w-auto shrink-0 object-contain", small ? "h-8" : "h-10")}
      />
      <div className="min-w-0 leading-tight">
        <div className={cn("truncate font-bold", small ? "text-sm" : "text-base")}>
          Maayon Groups
        </div>
        <div className="truncate text-[11px] opacity-70">Krishna Traders</div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useDB();
  const user = currentUser();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const logout = () => {
    signOut();
    navigate({ to: "/login", replace: true });
  };

  return (
    <div className="min-h-screen bg-background md:flex">
      <aside
        className={cn(
          "hidden md:flex sticky top-0 h-screen flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground p-3 transition-all",
          collapsed ? "w-[72px]" : "w-64",
        )}
      >
        <div className="flex items-center justify-between px-2 py-3">
          {collapsed ? (
            <img src={logo} alt="MAAYON" className="h-8 w-8 object-contain object-left" />
          ) : (
            <Brand />
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle sidebar"
            className="rounded-md p-1.5 hover:bg-sidebar-accent"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-5" />
            ) : (
              <PanelLeftClose className="size-5" />
            )}
          </button>
        </div>
        <div className="mt-2 flex-1 overflow-y-auto">
          <NavList collapsed={collapsed} />
        </div>
        <button
          onClick={logout}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-sidebar-accent"
        >
          <LogOut className="size-5" />
          {!collapsed && "Sign out"}
        </button>
      </aside>

      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-border bg-card text-primary px-4 h-16">
        <Brand small />
        <span className="text-xs font-medium text-foreground truncate max-w-[50%]">
          {user?.name}
        </span>
      </header>

      <main className="flex-1 min-w-0 px-4 pt-4 pb-28 md:p-8 md:pb-8 max-w-6xl md:mx-auto w-full">
        {children}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        {[
          { to: "/dashboard" as const, label: "Home", icon: LayoutDashboard },
          { to: "/employees" as const, label: "Employees", icon: Users },
          { to: "/employees/new" as const, label: "Add", icon: UserPlus },
        ].map((t) => {
          const active =
            t.to === "/employees"
              ? path === "/employees" || /^\/employees\/(?!new)/.test(path)
              : path === t.to;
          return (
            <Link
              key={t.to}
              to={t.to}
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-xs font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <t.icon className="size-6" />
              {t.label}
            </Link>
          );
        })}
        <button
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-1 py-2.5 text-xs font-medium text-muted-foreground"
        >
          <Menu className="size-6" />
          Menu
        </button>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          className="w-[85%] max-w-xs bg-sidebar text-sidebar-foreground overflow-y-auto"
        >
          <SheetHeader>
            <SheetTitle asChild>
              <div>
                <Brand />
              </div>
            </SheetTitle>
          </SheetHeader>
          <div className="px-3">
            <NavList onNavigate={() => setOpen(false)} />
          </div>
          <div className="px-3 pb-6">
            <button
              onClick={logout}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-sidebar-accent"
            >
              <LogOut className="size-5" />
              Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-primary">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: typeof Users;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-sand bg-card/60 px-6 py-10 text-center">
      <Icon className="size-9 text-muted-foreground" />
      <p className="mt-3 font-semibold">{title}</p>
      {text && <p className="mt-1 text-sm text-muted-foreground max-w-xs">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
