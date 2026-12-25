"use client";

import { useEffect, useState } from "react";
import { Save, Trash2, X } from "lucide-react";
import type { Transaction } from "@/types";
import { formatAmount, formatDateDisplay } from "@/lib/format";

interface NoteModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onSave: (txId: string, note: string) => Promise<void>;
}

export function NoteModal({ transaction, onClose, onSave }: NoteModalProps) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (transaction) {
      setNote(transaction.note || "");
      setError(null);
    }
  }, [transaction]);

  if (!transaction) return null;

  const isDebit = transaction.debitoCents > 0;
  const amountLabel = isDebit
    ? `Débito: ${formatAmount(transaction.debitoCents)}`
    : transaction.creditoCents > 0
      ? `Crédito: ${formatAmount(transaction.creditoCents)}`
      : `Saldo: ${formatAmount(transaction.saldoCents)}`;

  async function handleSubmit(newNote: string) {
    if (!transaction) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(transaction.id, newNote);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo guardar la nota. Revisa tu conexión."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 md:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Nota del movimiento"
    >
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border-2 border-slate-300 overflow-hidden">
        {/* Cabecera */}
        <div className="bg-slate-900 text-white px-7 py-5 flex items-center justify-between">
          <h3 className="text-2xl font-extrabold">
            {transaction.note ? "Editar nota" : "Agregar nota"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 px-4 py-2 text-lg font-bold transition"
          >
            <X className="w-6 h-6" />
            Cerrar
          </button>
        </div>

        {/* Resumen del movimiento */}
        <div className="p-7 space-y-5">
          <div className="rounded-2xl bg-slate-100 border border-slate-200 p-4 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-lg font-bold text-slate-800">
                Fecha: {formatDateDisplay(transaction.txDate)}
              </span>
              <span
                className={`text-xl font-extrabold tabular-nums ${
                  isDebit ? "text-red-700" : "text-emerald-700"
                }`}
              >
                {amountLabel}
              </span>
            </div>
            <p className="text-lg text-slate-700 font-medium">{transaction.description}</p>
          </div>

          <div>
            <label
              htmlFor="tx-note-input"
              className="block text-xl font-bold text-slate-900 mb-2"
            >
              Tu nota para recordar este movimiento:
            </label>
            <textarea
              id="tx-note-input"
              rows={3}
              maxLength={300}
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej: Pago de luz, Farmacia, Alquiler..."
              className="w-full rounded-2xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none p-4 text-2xl text-slate-950 bg-amber-50/40"
            />
          </div>

          {error && (
            <div className="rounded-2xl bg-red-50 border-2 border-red-300 px-4 py-3 text-lg font-semibold text-red-900">
              {error}
            </div>
          )}

          {/* Botones grandes */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              {transaction.note && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSubmit("")}
                  className="inline-flex items-center gap-2 rounded-2xl border-2 border-red-300 bg-red-50 hover:bg-red-100 text-red-800 px-5 py-4 text-xl font-bold transition disabled:opacity-50"
                >
                  <Trash2 className="w-6 h-6" />
                  Borrar nota
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-2xl border-2 border-slate-300 bg-white hover:bg-slate-100 text-slate-800 px-6 py-4 text-xl font-bold transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmit(note)}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-7 py-4 text-xl font-extrabold shadow-md transition disabled:opacity-50"
              >
                <Save className="w-6 h-6" />
                {saving ? "Guardando..." : "Guardar nota"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
