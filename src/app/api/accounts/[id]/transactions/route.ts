import { NextResponse } from "next/server";
import { requireTabletOrAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireTabletOrAdmin())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await context.params;
  const summaries = await db.listAccountSummaries();
  const account = summaries.find((a) => a.id === id);
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }

  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month") || undefined;
  const noteQuery = searchParams.get("note") || undefined;
  const amountQuery = searchParams.get("amount") || undefined;

  const { transactions, availableMonths, totalCount } = await db.queryTransactions(id, {
    month,
    noteQuery,
    amountQuery,
  });

  return NextResponse.json({
    account,
    transactions,
    availableMonths,
    totalCount,
    sortOrder: month ? "asc" : "desc",
  });
}
