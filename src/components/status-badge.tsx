const STYLES: Record<string, string> = {
  ok: "bg-green-100 text-green-800", active: "bg-green-100 text-green-800", trial: "bg-sky-100 text-sky-800",
  trial_expired: "bg-amber-100 text-amber-900", expired: "bg-amber-100 text-amber-900",
  suspended: "bg-red-100 text-red-800", cancelled: "bg-stone-200 text-stone-700", paid: "bg-green-100 text-green-800",
  pending: "bg-amber-100 text-amber-900",
};
const LABEL: Record<string, string> = { ok: "Live", trial_expired: "Trial ended", expired: "Payment due" };
export function StatusBadge({ s }: { s: string }) {
  return <span className={`badge ${STYLES[s] ?? "bg-stone-100 text-stone-700"}`}>{LABEL[s] ?? s.replace("_", " ")}</span>;
}
