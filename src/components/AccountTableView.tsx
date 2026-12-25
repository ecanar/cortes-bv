"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  FileText,
  Pencil,
  Plus,
  Search,
  StickyNote,
  WifiOff,
  X,
} from "lucide-react";
import type { AccountSummary, Transaction } from "@/types";
import { formatAmount, formatDateDisplay, formatMonthLabel } from "@/lib/format";
import { NoteModal } from "@/components/NoteModal";
import { TabletAutoLock } from "@/components/TabletAutoLock";
import { loadAccountTxCache, saveAccountTxCache } from "@/lib/offline-cache";

interface AccountTableViewProps {
  accountId: string;
}

export function AccountTableView({ accountId }: AccountTableViewProps) {
  const router = useRouter();
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [canEditNotes, setCanEditNotes] = useState(false);

  // Filtros
  const [selectedMonth, setSelectedMonth] = useState<string>(""); // "" = Listado total
  const [noteQuery, setNoteQuery] = useState<string>("");
  const [onlyWithNotes, setOnlyWithNotes] = useState<boolean>(false);
  const [amountQuery, setAmountQuery] = useState<string>("");

  // Modal de notas y detalle expandible de fila (Oficina / Nº Documento)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);

  const handleAutoLock = useCallback(() => {
    router.replace("/");
  }, [router]);

  const loadData = useCallback(async () => {
    if (
      typeof window !== "undefined" &&
      window.sessionStorage.getItem("cortesbv_tab_unlocked") !== "1"
    ) {
      router.replace("/");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/accounts/${accountId}/transactions`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        router.push("/");
        return;
      }
      if (!res.ok) {
        throw new Error("No se pudo cargar esta cuenta.");
      }
      const data = (await res.json()) as {
        account: AccountSummary;
        transactions: Transaction[];
        availableMonths: string[];
        canEditNotes?: boolean;
      };
      setAccount(data.account);
      setAllTransactions(data.transactions);
      setAvailableMonths(data.availableMonths);
      setCanEditNotes(Boolean(data.canEditNotes));
      setOfflineMode(false);
      saveAccountTxCache(accountId, {
        account: data.account,
        transactions: data.transactions,
        availableMonths: data.availableMonths,
      });
    } catch {
      const cached = loadAccountTxCache(accountId);
      if (cached) {
        setAccount(cached.data.account);
        setAllTransactions(cached.data.transactions);
        setAvailableMonths(cached.data.availableMonths);
        setOfflineMode(true);
      } else {
        setError("Sin conexión a internet y no hay copia guardada de esta cuenta.");
      }
    } finally {
      setLoading(false);
    }
  }, [accountId, router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Filtrado y ordenamiento instantáneo:
  // - Si se filtró por un mes específico: menor a mayor (del 1.º a fin de mes -> seq ASC)
  // - Si es listado total (Todos): más reciente a más antiguo -> seq DESC
  const displayedTransactions = useMemo(() => {
    const isMonthly = selectedMonth !== "";
    let list = allTransactions;

    if (isMonthly) {
      list = list.filter((tx) => tx.txDate.startsWith(selectedMonth));
    }

    if (onlyWithNotes) {
      list = list.filter((tx) => tx.note.trim().length > 0);
    }

    if (noteQuery.trim() !== "") {
      const q = noteQuery.trim().toLowerCase();
      list = list.filter((tx) => tx.note.toLowerCase().includes(q));
    }

    if (amountQuery.trim() !== "") {
      const cleaned = amountQuery.replace(/[\s,$]/g, "").trim();
      const num = Number(cleaned.replace(",", "."));
      list = list.filter((tx) => {
        const debStr = (tx.debitoCents / 100).toFixed(2);
        const credStr = (tx.creditoCents / 100).toFixed(2);
        if (Number.isFinite(num) && num > 0) {
          const targetCents = Math.round(num * 100);
          if (tx.debitoCents === targetCents || tx.creditoCents === targetCents) {
            return true;
          }
          if (!cleaned.includes(".") && !cleaned.includes(",")) {
            return (
              Math.floor(tx.debitoCents / 100) === Math.floor(num) ||
              Math.floor(tx.creditoCents / 100) === Math.floor(num)
            );
          }
        }
        return (
          (tx.debitoCents > 0 && debStr.includes(cleaned)) ||
          (tx.creditoCents > 0 && credStr.includes(cleaned))
        );
      });
    }

    return [...list].sort((a, b) => (isMonthly ? a.seq - b.seq : b.seq - a.seq));
  }, [allTransactions, selectedMonth, onlyWithNotes, noteQuery, amountQuery]);

  const hasActiveFilters =
    selectedMonth !== "" || onlyWithNotes || noteQuery.trim() !== "" || amountQuery.trim() !== "";

  function clearFilters() {
    setSelectedMonth("");
    setOnlyWithNotes(false);
    setNoteQuery("");
    setAmountQuery("");
  }

  async function handleSaveNote(txId: string, note: string) {
    const res = await fetch(`/api/transactions/${txId}/note`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "No se pudo guardar la nota.");
    }
    const { transaction } = (await res.json()) as { transaction: Transaction };
    setAllTransactions((prev) => {
      const next = prev.map((t) => (t.id === txId ? transaction : t));
      if (account) {
        saveAccountTxCache(accountId, {
          account,
          transactions: next,
          availableMonths,
        });
      }
      return next;
    });
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-2xl font-bold text-slate-700">Cargando movimientos...</div>
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="min-h-screen bg-slate-100 p-8 flex flex-col items-center justify-center gap-6">
        <div className="rounded-3xl bg-white border-2 border-red-200 p-8 max-w-xl text-center shadow-md">
          <p className="text-2xl font-bold text-red-900">
            {error || "No se encontró esta cuenta."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-blue-800 text-white px-7 py-4 text-xl font-bold"
          >
            <ArrowLeft className="w-6 h-6" />
            Volver a mis cuentas
          </Link>
        </div>
      </div>
    );
  }

  const isMonthly = selectedMonth !== "";
  const typeLabel = account.type === "ahorro" ? "Ahorro" : "Cuenta Corriente";

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Cabecera superior compacta con color de cuenta */}
      <header
        className="text-white px-5 py-2 shadow-md"
        style={{ backgroundColor: account.color }}
      >
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-950 hover:bg-slate-100 px-4 py-2 text-base font-extrabold shadow-sm transition active:scale-95"
            >
              <ArrowLeft className="w-5 h-5" />
              Volver
            </Link>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black leading-tight">{account.name}</h1>
                <span className="text-xs font-bold uppercase bg-black/25 px-2.5 py-0.5 rounded-full">
                  {typeLabel}
                </span>
              </div>
              <p className="text-xs md:text-sm text-white/90 font-medium leading-tight">
                {account.latestTxDate
                  ? `Último corte: ${formatDateDisplay(account.latestTxDate)}`
                  : "Aún sin cortes cargados"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {offlineMode && (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 text-amber-950 px-3 py-1.5 text-sm font-bold">
                <WifiOff className="w-4 h-4" />
                Sin internet
              </div>
            )}

            <div className="rounded-xl bg-black/20 px-4 py-1 text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/85 leading-tight">
                Saldo actual
              </div>
              <div className="text-2xl md:text-3xl font-black tabular-nums leading-tight">
                {account.latestBalanceCents !== null
                  ? formatAmount(account.latestBalanceCents)
                  : "—"}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Barra de filtros horizontal compacta */}
      <section className="bg-white border-b-2 border-slate-200 px-5 py-2 shadow-xs">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-end gap-3">
          {/* Selector de mes */}
          <div className="min-w-[230px] flex-1">
            <label
              htmlFor="filter-month"
              className="block text-xs font-bold text-slate-700 mb-0.5"
            >
              Ver por mes
            </label>
            <select
              id="filter-month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full h-10 rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none bg-slate-50 px-3 text-base font-bold text-slate-900"
            >
              <option value="">Listado total (más reciente primero)</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)} (del 1.º a fin de mes)
                </option>
              ))}
            </select>
          </div>

          {/* Filtro por nota */}
          <div className="min-w-[200px] flex-1">
            <label
              htmlFor="filter-note"
              className="block text-xs font-bold text-slate-700 mb-0.5"
            >
              Filtrar por nota
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="filter-note"
                type="text"
                value={noteQuery}
                onChange={(e) => setNoteQuery(e.target.value)}
                placeholder="Buscar palabra en nota..."
                className="w-full h-10 rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none bg-slate-50 pl-9 pr-3 text-base text-slate-900"
              />
            </div>
          </div>

          {/* Filtro por monto */}
          <div className="w-44">
            <label
              htmlFor="filter-amount"
              className="block text-xs font-bold text-slate-700 mb-0.5"
            >
              Filtrar por monto
            </label>
            <input
              id="filter-amount"
              type="text"
              inputMode="decimal"
              value={amountQuery}
              onChange={(e) => setAmountQuery(e.target.value)}
              placeholder="Ej: 225 o 39.63"
              className="w-full h-10 rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none bg-slate-50 px-3 text-base text-slate-900 tabular-nums"
            />
          </div>

          {/* Botón rápido Solo con nota */}
          <button
            type="button"
            onClick={() => setOnlyWithNotes((prev) => !prev)}
            className={`h-10 inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 text-sm font-bold transition ${
              onlyWithNotes
                ? "bg-amber-200 border-amber-500 text-amber-950"
                : "bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100"
            }`}
          >
            <StickyNote className="w-4 h-4" />
            Solo con nota
          </button>

          {/* Limpiar filtros */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="h-10 inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white px-3.5 text-sm font-bold transition"
            >
              <X className="w-4 h-4" />
              Limpiar
            </button>
          )}
        </div>

        {/* Línea informativa del orden actual */}
        <div className="max-w-[1440px] mx-auto mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
          <div className="inline-flex items-center gap-1.5">
            {isMonthly ? (
              <>
                <ArrowUpNarrowWide className="w-4 h-4 text-blue-700" />
                <span>
                  Mostrando <strong>{formatMonthLabel(selectedMonth)}</strong> ordenado del{" "}
                  <strong>1.º hasta fin de mes</strong>
                </span>
              </>
            ) : (
              <>
                <ArrowDownWideNarrow className="w-4 h-4 text-blue-700" />
                <span>
                  Mostrando <strong>listado total</strong> ordenado de{" "}
                  <strong>más reciente a más antiguo</strong>
                </span>
              </>
            )}
          </div>

          <div>
            {displayedTransactions.length}{" "}
            {displayedTransactions.length === 1 ? "movimiento" : "movimientos"}
          </div>
        </div>
      </section>

      {/* Tabla horizontal de movimientos */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 md:px-5 py-2.5">
        {displayedTransactions.length === 0 ? (
          <div className="rounded-2xl bg-white border-2 border-slate-200 p-8 text-center shadow-xs">
            <FileText className="w-10 h-10 text-slate-400 mx-auto mb-2" />
            <p className="text-xl font-bold text-slate-800">
              {allTransactions.length === 0
                ? "Esta cuenta todavía no tiene movimientos cargados."
                : "No se encontraron movimientos con esos filtros."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 rounded-xl bg-blue-800 text-white px-5 py-2.5 text-base font-bold"
              >
                Ver todos los movimientos
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white border-2 border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto max-h-[calc(100vh-175px)] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-slate-900 text-white">
                  <tr>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide whitespace-nowrap w-28">
                      Fecha
                    </th>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide">
                      Descripción
                    </th>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide w-48 lg:w-56">
                      Nota
                    </th>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide text-right whitespace-nowrap w-28">
                      Débito
                    </th>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide text-right whitespace-nowrap w-28">
                      Crédito
                    </th>
                    <th className="py-2 px-3.5 text-sm font-extrabold uppercase tracking-wide text-right whitespace-nowrap w-32">
                      Saldo
                    </th>
                    {canEditNotes && (
                      <th className="py-2 px-3 text-sm font-extrabold uppercase tracking-wide text-center whitespace-nowrap w-24">
                        Acción
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayedTransactions.map((tx, idx) => {
                    const isEven = idx % 2 === 1;
                    const isExpanded = expandedTxId === tx.id;
                    const debitoText = formatAmount(tx.debitoCents, true);
                    const creditoText = formatAmount(tx.creditoCents, true);
                    const saldoText = formatAmount(tx.saldoCents, false);

                    return (
                      <tr
                        key={tx.id}
                        className={`${
                          isEven ? "bg-slate-50/80" : "bg-white"
                        } hover:bg-blue-50/50 transition-colors`}
                      >
                        {/* Fecha */}
                        <td className="py-2 px-3.5 text-base font-bold text-slate-900 whitespace-nowrap align-top tabular-nums">
                          {formatDateDisplay(tx.txDate)}
                        </td>

                        {/* Descripción + detalle opcional al tocar */}
                        <td className="py-2 px-3.5 align-top">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTxId((prev) => (prev === tx.id ? null : tx.id))
                            }
                            className="text-left w-full group"
                            title="Toca para ver oficina y número de documento"
                          >
                            <div className="text-base font-medium text-slate-900 leading-snug break-words">
                              {tx.description}
                            </div>
                          </button>

                          {isExpanded && (tx.oficina || tx.docNumber) && (
                            <div className="mt-1 text-xs text-slate-600 flex flex-wrap gap-3">
                              {tx.oficina && (
                                <span>
                                  <strong>Oficina:</strong> {tx.oficina}
                                </span>
                              )}
                              {tx.docNumber && (
                                <span>
                                  <strong>Documento:</strong> {tx.docNumber}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Nota (visible para todos; solo lectura para usuario normal) */}
                        <td className="py-2 px-3 align-top">
                          {tx.note && (
                            <span className="inline-flex items-start gap-1 rounded-lg bg-amber-100 border border-amber-300 px-2 py-0.5 text-sm font-bold text-amber-950 leading-snug break-words">
                              <StickyNote className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                              <span>{tx.note}</span>
                            </span>
                          )}
                        </td>

                        {/* Débito (vacío si es 0) */}
                        <td className="py-2 px-3.5 text-right text-lg font-extrabold text-red-700 whitespace-nowrap align-top tabular-nums">
                          {debitoText}
                        </td>

                        {/* Crédito (vacío si es 0) */}
                        <td className="py-2 px-3.5 text-right text-lg font-extrabold text-emerald-700 whitespace-nowrap align-top tabular-nums">
                          {creditoText}
                        </td>

                        {/* Saldo */}
                        <td className="py-2 px-3.5 text-right text-lg font-black text-slate-950 whitespace-nowrap align-top tabular-nums">
                          {saldoText}
                        </td>

                        {/* Botón Nota (solo visible para Administrador) */}
                        {canEditNotes && (
                          <td className="py-1.5 px-3 text-center align-top">
                            <button
                              type="button"
                              disabled={offlineMode}
                              onClick={() => setEditingTx(tx)}
                              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-sm font-bold border-2 transition active:scale-95 disabled:opacity-40 ${
                                tx.note
                                  ? "bg-amber-100 border-amber-400 text-amber-950 hover:bg-amber-200"
                                  : "bg-slate-100 border-slate-300 text-slate-800 hover:bg-blue-100 hover:border-blue-400"
                              }`}
                            >
                              {tx.note ? (
                                <>
                                  <Pencil className="w-3.5 h-3.5" />
                                  Editar
                                </>
                              ) : (
                                <>
                                  <Plus className="w-4 h-4" />
                                  Nota
                                </>
                              )}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <TabletAutoLock enabled={true} onLock={handleAutoLock} />
      {canEditNotes && (
        <NoteModal
          transaction={editingTx}
          onClose={() => setEditingTx(null)}
          onSave={handleSaveNote}
        />
      )}
    </div>
  );
}
