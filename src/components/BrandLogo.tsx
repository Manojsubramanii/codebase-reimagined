import logo from "@/assets/maayon_logo.png.asset.json";
import { cn } from "@/lib/utils";

type Props = {
  variant?: "stacked" | "horizontal";
  theme?: "light" | "dark" | "mono";
  size?: "xs" | "sm" | "md" | "lg";
  /** Tamil names are shown only on Tamil payslips. */
  tamil?: boolean;
  className?: string;
};

const MARK = { xs: "h-7", sm: "h-9", md: "h-12", lg: "h-20" };
const MAIN = { xs: "text-base", sm: "text-lg", md: "text-xl", lg: "text-3xl" };
const SUB = { xs: "text-[11px]", sm: "text-xs", md: "text-sm", lg: "text-base" };

/** Single Maayon Groups / Krishna Traders lockup used everywhere. */
export function BrandLogo({
  variant = "horizontal",
  theme = "light",
  size = "md",
  tamil = false,
  className,
}: Props) {
  const tone =
    theme === "dark"
      ? "text-primary-foreground"
      : theme === "mono"
        ? "text-foreground"
        : "text-primary";
  return (
    <div
      className={cn(
        "flex items-center gap-3",
        variant === "stacked" && "flex-col text-center",
        tone,
        className,
      )}
    >
      <img
        src={logo.url}
        alt="Maayon Groups"
        className={cn("w-auto shrink-0", MARK[size], theme === "mono" && "brand-mono")}
      />
      <div className="leading-tight min-w-0">
        <div className={cn("font-brand font-bold", MAIN[size])}>Maayon Groups</div>
        {tamil && (
          <div lang="ta" className="font-brand-ta font-bold text-sm">
            மாயோன் குழுமம்
          </div>
        )}
        <div className={cn("brand-divider my-1", variant === "stacked" && "mx-auto")} />
        <div className={cn("font-sans font-bold", SUB[size])}>Krishna Traders</div>
        {tamil && (
          <div lang="ta" className="font-tamil font-bold text-[11px]">
            கிருஷ்ணா டிரேடர்ஸ்
          </div>
        )}
      </div>
    </div>
  );
}
