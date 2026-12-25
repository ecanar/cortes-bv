import { NextResponse } from "next/server";
import { getSessionState } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionState();
  if (!session.tabletUnlocked && !session.adminUnlocked) {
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

  const safeTransactions = session.adminUnlocked
    ? transactions
    : transactions.map((tx) => ({ ...tx, note: "" }));

  return NextResponse.json({
    account,
    transactions: safeTransactions,
    availableMonths,
    totalCount,
    sortOrder: month ? "asc" : "desc",
    canEditNotes: session.adminUnlocked,
  });
}
