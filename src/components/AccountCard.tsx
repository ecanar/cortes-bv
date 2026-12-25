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
        className="px-6 py-4 flex items-center justify-between text-white"
        style={{ backgroundColor: account.color }}
      >
        <span className="text-lg font-bold uppercase tracking-wider bg-black/20 px-3.5 py-1 rounded-full">
          {typeLabel}
        </span>
        {account.fileCode && (
          <span className="text-base font-semibold opacity-90">{account.fileCode}</span>
        )}
      </div>

      {/* Cuerpo de la tarjeta */}
      <div className="p-6 flex flex-col justify-between gap-5">
        <div>
          <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 leading-tight">
            {account.name}
          </h2>
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 px-5 py-4">
          <div className="text-base font-semibold text-slate-600 uppercase tracking-wide">
            Último saldo
          </div>
          <div className="mt-1 text-4xl md:text-[42px] font-black text-slate-950 tabular-nums leading-none">
            {account.latestBalanceCents !== null
              ? formatAmount(account.latestBalanceCents)
              : "Sin datos"}
          </div>
        </div>

        <div className="flex items-center justify-between text-slate-700 pt-1">
          <div className="flex items-center gap-2 text-lg font-medium">
            <Calendar className="w-5 h-5 text-slate-500 shrink-0" />
            <span>
              {account.latestTxDate
                ? `Al ${formatDateDisplay(account.latestTxDate)}`
                : "Aún sin cortes"}
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 text-lg font-bold text-blue-800 group-hover:translate-x-0.5 transition">
            Entrar
            <ArrowRight className="w-5 h-5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
