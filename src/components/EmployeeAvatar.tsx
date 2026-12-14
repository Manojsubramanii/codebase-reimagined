import { cn } from "@/lib/utils";

export function EmployeeAvatar({
  name,
  photo,
  className,
}: {
  name: string;
  photo: string | null;
  className?: string;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return photo ? (
    <img
      src={photo}
      alt={name}
      className={cn("size-11 rounded-full object-cover border border-beige", className)}
    />
  ) : (
    <div
      className={cn(
        "size-11 rounded-full bg-beige text-primary font-semibold flex items-center justify-center",
        className,
      )}
    >
      {initials || "?"}
    </div>
  );
}
