type ClassValue = string | number | false | null | undefined | ClassValue[];

export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  for (const input of inputs) {
    if (!input) continue;
    if (Array.isArray(input)) out.push(cn(...input));
    else out.push(String(input));
  }
  return out.join(" ");
}

export function riskBadgeClass(level: string): string {
  switch (level) {
    case "CRITICAL":
      return "bg-crimson/15 text-crimson border-crimson/40";
    case "WARNING":
      return "bg-warn/15 text-warn border-warn/40";
    default:
      return "bg-healthy/15 text-healthy border-healthy/40";
  }
}

export function fmtDosr(days: number): string {
  if (days >= 9999) return "∞";
  return `${days.toFixed(1)}d`;
}
