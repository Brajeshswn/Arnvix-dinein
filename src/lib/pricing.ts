import type { Plan } from "@/lib/types";

export type Cycle = "monthly" | "yearly";

// Tables we charge for. A per-table plan never bills fewer than its minimum. Keep in step with private.plan_amount in the database.
export const billedTables = (p: Plan, tables: number) => Math.max(tables || 0, p.min_tables ?? 1);

export const planRate = (p: Plan, cycle: Cycle) => Number(cycle === "yearly" ? p.price_yearly : p.price_monthly);

export const planAmount = (p: Plan, cycle: Cycle, tables: number) => planRate(p, cycle) * (p.per_table ? billedTables(p, tables) : 1);

// A plan with no yearly price is sold monthly only.
export const hasYearly = (p: Plan) => Number(p.price_yearly) > 0;
