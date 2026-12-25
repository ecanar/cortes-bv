"use client";

import Link from "next/link";
import { ArrowRight, Calendar } from "lucide-react";
import type { AccountSummary } from "@/types";
import { formatAmount, formatDateDisplay } from "@/lib/format";

interface AccountCardProps {
  account: AccountSummary;
}

export function AccountCard({ account }: AccountCardProps) {
  const typeLabel = account.type === "ahorro" ? "Ahorro" : "Cuenta Corriente";

  return (
    <Link
      href={`/cuenta/${account.id}`}
      className="group block rounded-3xl bg-white border-2 border-slate-200 shadow-md hover:shadow-xl hover:border-slate-400 active:scale-[0.99] transition overflow-hidden"
    >
      {/* Banda superior con el color distintivo de la cuenta */}
      <div
        className="px-4 py-2 flex items-center justify-between text-white"
        style={{ backgroundColor: account.color }}
      >
        <span className="text-sm font-bold uppercase tracking-wider bg-black/20 px-3 py-0.5 rounded-full">
          {typeLabel}
        </span>
        {account.fileCode && (
          <span className="text-sm font-semibold opacity-90">{account.fileCode}</span>
        )}
      </div>

      {/* Cuerpo de la tarjeta */}
      <div className="p-3.5 flex flex-col justify-between gap-2.5">
        <div>
          <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 leading-tight">
            {account.name}
          </h2>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2">
          <div className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
            Último saldo
          </div>
          <div className="mt-0.5 text-3xl md:text-4xl font-black text-slate-950 tabular-nums leading-none">
            {account.latestBalanceCents !== null
              ? formatAmount(account.latestBalanceCents)
              : "Sin datos"}
          </div>
        </div>

        <div className="flex items-center justify-between text-slate-700 pt-0">
          <div className="flex items-center gap-1.5 text-base font-medium">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              {account.latestTxDate
                ? `Al ${formatDateDisplay(account.latestTxDate)}`
                : "Aún sin cortes"}
            </span>
          </div>

          <span className="inline-flex items-center gap-1 text-base font-bold text-blue-800 group-hover:translate-x-0.5 transition">
            Entrar
            <ArrowRight className="w-4 h-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}
