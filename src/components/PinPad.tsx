"use client";

import { useState } from "react";
import Link from "next/link";
import { Delete, Lock, ShieldCheck } from "lucide-react";

interface PinPadProps {
  onSuccess: () => void;
}

export function PinPad({ onSuccess }: PinPadProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitPin(code: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "PIN incorrecto. Intenta de nuevo.");
        setPin("");
        return;
      }
      onSuccess();
    } catch {
      setError("Sin conexión al servidor. Revisa el Wi-Fi e intenta de nuevo.");
      setPin("");
    } finally {
      setLoading(false);
    }
  }

  function handleDigit(digit: string) {
    if (loading || pin.length >= 4) return;
    setError(null);
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  }

  function handleBackspace() {
    if (loading) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }

  function handleClear() {
    if (loading) return;
    setError(null);
    setPin("");
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-slate-100 p-6 md:p-10">
      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-4xl bg-white rounded-3xl shadow-xl border-2 border-slate-200 p-8 md:p-10 grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
          {/* Lado izquierdo: mensaje claro e indicadores del PIN */}
          <div className="flex flex-col items-center md:items-start text-center md:text-left gap-5">
            <div className="w-20 h-20 rounded-2xl bg-blue-900 text-white flex items-center justify-center shadow-md">
              <Lock className="w-10 h-10" />
            </div>

            <div>
              <h1 className="text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
                Mis Cuentas
              </h1>
              <p className="mt-2 text-xl md:text-2xl text-slate-700 leading-snug">
                Ingresa tu clave de <strong>4 números</strong> para ver tus saldos.
              </p>
            </div>

            {/* 4 círculos grandes de progreso */}
            <div className="flex items-center gap-5 my-2" aria-label="Progreso de clave">
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`w-14 h-14 rounded-2xl border-3 flex items-center justify-center transition-all ${
                      filled
                        ? "bg-blue-900 border-blue-900 shadow-sm"
                        : "bg-slate-50 border-slate-300"
                    }`}
                  >
                    {filled && <div className="w-5 h-5 rounded-full bg-white" />}
                  </div>
                );
              })}
            </div>

            {loading && (
              <p className="text-xl font-semibold text-blue-800">Verificando clave...</p>
            )}

            {error && (
              <div className="w-full rounded-2xl bg-red-50 border-2 border-red-300 px-5 py-4 text-red-900 text-xl font-semibold">
                {error}
              </div>
            )}
          </div>

          {/* Lado derecho: teclado numérico gigante */}
          <div className="grid grid-cols-3 gap-4">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={loading}
                onClick={() => handleDigit(digit)}
                className="h-20 md:h-22 rounded-2xl bg-slate-50 hover:bg-blue-50 active:bg-blue-100 border-2 border-slate-300 text-4xl font-bold text-slate-900 shadow-sm transition active:scale-95 disabled:opacity-50"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              disabled={loading || pin.length === 0}
              onClick={handleClear}
              className="h-20 md:h-22 rounded-2xl bg-amber-50 hover:bg-amber-100 active:bg-amber-200 border-2 border-amber-300 text-xl font-bold text-amber-950 shadow-sm transition active:scale-95 disabled:opacity-40"
            >
              Limpiar
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleDigit("0")}
              className="h-20 md:h-22 rounded-2xl bg-slate-50 hover:bg-blue-50 active:bg-blue-100 border-2 border-slate-300 text-4xl font-bold text-slate-900 shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              0
            </button>

            <button
              type="button"
              disabled={loading || pin.length === 0}
              onClick={handleBackspace}
              aria-label="Borrar último número"
              className="h-20 md:h-22 rounded-2xl bg-slate-200 hover:bg-slate-300 active:bg-slate-400 border-2 border-slate-300 text-slate-900 flex flex-col items-center justify-center gap-0.5 shadow-sm transition active:scale-95 disabled:opacity-40"
            >
              <Delete className="w-7 h-7" />
              <span className="text-base font-bold">Borrar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Acceso destacado para el administrador */}
      <div className="mt-4 flex justify-end">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2.5 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white text-lg font-bold px-5 py-3 rounded-2xl shadow-md transition"
        >
          <ShieldCheck className="w-5 h-5" />
          Panel Administrador
        </Link>
      </div>
    </div>
  );
}
