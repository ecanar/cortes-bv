"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Lock, RefreshCw, ShieldCheck, WifiOff } from "lucide-react";
import type { AccountSummary } from "@/types";
import { PinPad } from "@/components/PinPad";
import { AccountCard } from "@/components/AccountCard";
import { TabletAutoLock } from "@/components/TabletAutoLock";
import { loadAccountsCache, saveAccountsCache } from "@/lib/offline-cache";

export default function HomePage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setError(null);
    try {
      const res = await fetch("/api/accounts", { cache: "no-store" });
      if (res.status === 401) {
        setUnlocked(false);
        return;
      }
      if (!res.ok) {
        throw new Error("No se pudieron cargar las cuentas.");
      }
      const data = (await res.json()) as { accounts: AccountSummary[] };
      setAccounts(data.accounts);
      setOfflineMode(false);
      setOfflineSavedAt(null);
      saveAccountsCache(data.accounts);
    } catch {
      const cached = loadAccountsCache();
      if (cached && cached.data.length > 0) {
        setAccounts(cached.data);
        setOfflineMode(true);
        setOfflineSavedAt(cached.savedAt);
      } else {
        setError("Sin conexión a internet. Revisa el Wi-Fi e intenta nuevamente.");
      }
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  const checkSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as {
        tabletUnlocked: boolean;
        adminUnlocked: boolean;
      };
      const tabUnlocked =
        typeof window !== "undefined" &&
        window.sessionStorage.getItem("cortesbv_tab_unlocked") === "1";

      // Siempre exigir el PIN de 4 dígitos al abrir una nueva ventana/app
      if ((data.tabletUnlocked || data.adminUnlocked) && tabUnlocked) {
        setUnlocked(true);
        await fetchAccounts();
        return;
      }

      // Si se cerró y volvió a abrir la ventana/app, cerrar sesión de tablet y pedir PIN
      if (data.tabletUnlocked && !tabUnlocked) {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope: "tablet" }),
        }).catch(() => {});
      }
      setUnlocked(false);
    } catch {
      // Si no hay internet pero ya desbloqueó en esta ventana y hay caché, permitir consultar offline
      const tabUnlocked =
        typeof window !== "undefined" &&
        window.sessionStorage.getItem("cortesbv_tab_unlocked") === "1";
      const cached = loadAccountsCache();
      if (tabUnlocked && cached && cached.data.length > 0) {
        setUnlocked(true);
        setAccounts(cached.data);
        setOfflineMode(true);
        setOfflineSavedAt(cached.savedAt);
      } else {
        setUnlocked(false);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, [fetchAccounts]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  async function handleLock() {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("cortesbv_tab_unlocked");
    }
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "tablet" }),
      });
    } catch {
      // Ignorar si está offline
    }
    setUnlocked(false);
  }

  const handleAutoLock = useCallback(() => {
    setUnlocked(false);
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-2xl font-bold text-slate-700">Cargando tus cuentas...</div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <PinPad
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("cortesbv_tab_unlocked", "1");
          }
          setUnlocked(true);
          void fetchAccounts();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <TabletAutoLock enabled={unlocked} onLock={handleAutoLock} />
      {/* Barra superior amplia */}
      <header className="bg-white border-b-2 border-slate-200 px-6 md:px-10 py-5 sticky top-0 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight">
              Mis Cuentas
            </h1>
            <p className="text-lg text-slate-600 font-medium">
              Toca una cuenta para ver sus movimientos y notas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {offlineMode && (
              <div className="inline-flex items-center gap-2 rounded-2xl bg-amber-100 border-2 border-amber-300 px-4 py-2.5 text-amber-950 text-base font-bold">
                <WifiOff className="w-5 h-5" />
                <span>
                  Sin internet (copia guardada
                  {offlineSavedAt
                    ? ` ${new Date(offlineSavedAt).toLocaleDateString("es-EC")}`
                    : ""}
                  )
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void fetchAccounts()}
              disabled={loadingAccounts}
              className="inline-flex items-center gap-2.5 rounded-2xl bg-blue-800 hover:bg-blue-900 text-white px-6 py-3.5 text-xl font-bold shadow-sm transition active:scale-95 disabled:opacity-60"
            >
              <RefreshCw className={`w-6 h-6 ${loadingAccounts ? "animate-spin" : ""}`} />
              Actualizar
            </button>

            <Link
              href="/admin"
              className="inline-flex items-center gap-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3.5 text-xl font-bold shadow-sm transition active:scale-95"
            >
              <ShieldCheck className="w-6 h-6" />
              Admin
            </Link>

            <button
              type="button"
              onClick={() => void handleLock()}
              className="inline-flex items-center gap-2 rounded-2xl bg-slate-200 hover:bg-slate-300 text-slate-900 px-5 py-3.5 text-xl font-bold transition active:scale-95"
            >
              <Lock className="w-5 h-5" />
              Bloquear
            </button>
          </div>
        </div>
      </header>

      {/* Grid horizontal de las 5 cuentas */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 md:px-10 py-8">
        {error && (
          <div className="mb-6 rounded-2xl bg-red-50 border-2 border-red-300 p-5 text-xl font-semibold text-red-900">
            {error}
          </div>
        )}

        {loadingAccounts && accounts.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-64 rounded-3xl bg-white border-2 border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : accounts.length === 0 ? (
          <div className="rounded-3xl bg-white border-2 border-slate-200 p-10 text-center">
            <p className="text-2xl font-bold text-slate-800">
              Todavía no hay cuentas configuradas.
            </p>
            <p className="mt-2 text-lg text-slate-600">
              Entra al Panel Administrador para crear o configurar las cuentas y subir los cortes.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {accounts.map((acc) => (
              <AccountCard key={acc.id} account={acc} />
            ))}
          </div>
        )}
      </main>

    </div>
  );
}
