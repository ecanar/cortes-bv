"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  LogOut,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { Account, AccountSummary, AccountType, ImportBatch, MergePreview } from "@/types";
import {
  ACCOUNT_COLOR_PRESETS,
  formatAmount,
  formatDateDisplay,
  formatDateTimeShort,
} from "@/lib/format";

type AdminTab = "upload" | "history" | "accounts" | "security";

interface QueuedFileItem {
  localId: string;
  file: File;
  loading: boolean;
  error: string | null;
  selectedAccountId: string;
  detectedAccount: Account | null;
  preview: MergePreview | null;
  committed: boolean;
  committing: boolean;
  commitMessage: string | null;
}

export function AdminDashboard() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [storageMode, setStorageMode] = useState<"neon" | "local">("local");
  const [hasCustomPin, setHasCustomPin] = useState(false);
  const [hasCustomAdminPassword, setHasCustomAdminPassword] = useState(false);

  // Login form
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Main admin state
  const [activeTab, setActiveTab] = useState<AdminTab>("upload");
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  // Upload queue
  const [queue, setQueue] = useState<QueuedFileItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Accounts editing
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    type: AccountType;
    color: string;
    fileCode: string;
  }>({ name: "", type: "ahorro", color: "#1D4ED8", fileCode: "" });

  const [newAccForm, setNewAccForm] = useState<{
    name: string;
    type: AccountType;
    color: string;
    fileCode: string;
  }>({ name: "", type: "ahorro", color: "#1D4ED8", fileCode: "" });
  const [showNewAccount, setShowNewAccount] = useState(false);

  // Security form
  const [newPin, setNewPin] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [savingSecurity, setSavingSecurity] = useState(false);

  const loadAdminData = useCallback(async () => {
    const [accRes, batchRes, setRes] = await Promise.all([
      fetch("/api/accounts", { cache: "no-store" }),
      fetch("/api/batches", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ]);
    if (accRes.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (accRes.ok) {
      const d = (await accRes.json()) as { accounts: AccountSummary[] };
      setAccounts(d.accounts);
    }
    if (batchRes.ok) {
      const d = (await batchRes.json()) as { batches: ImportBatch[] };
      setBatches(d.batches);
    }
    if (setRes.ok) {
      const s = (await setRes.json()) as {
        storageMode: "neon" | "local";
        hasCustomPin: boolean;
        hasCustomAdminPassword: boolean;
      };
      setStorageMode(s.storageMode);
      setHasCustomPin(s.hasCustomPin);
      setHasCustomAdminPassword(s.hasCustomAdminPassword);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const data = (await res.json()) as {
          adminUnlocked: boolean;
          storageMode: "neon" | "local";
          hasCustomPin: boolean;
          hasCustomAdminPassword: boolean;
        };
        setStorageMode(data.storageMode);
        setHasCustomPin(data.hasCustomPin);
        setHasCustomAdminPassword(data.hasCustomAdminPassword);
        if (data.adminUnlocked) {
          setAuthenticated(true);
          await loadAdminData();
        }
      } finally {
        setChecking(false);
      }
    }
    void init();
  }, [loadAdminData]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, remember }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || "Contraseña incorrecta.");
        return;
      }
      setAuthenticated(true);
      setPassword("");
      await loadAdminData();
    } catch {
      setLoginError("Error de conexión. Intenta nuevamente.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "admin" }),
    });
    setAuthenticated(false);
  }

  // ==================== UPLOAD & PREVIEW ====================
  async function analyzeFile(localId: string, file: File, overrideAccountId?: string) {
    setQueue((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, loading: true, error: null } : item
      )
    );

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (overrideAccountId) {
        formData.append("accountId", overrideAccountId);
      }

      const res = await fetch("/api/import/preview", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setQueue((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? { ...item, loading: false, error: data.error || "Error leyendo archivo." }
              : item
          )
        );
        return;
      }

      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? {
                ...item,
                loading: false,
                error: null,
                detectedAccount: data.detectedAccount ?? null,
                selectedAccountId: data.detectedAccount?.id ?? overrideAccountId ?? "",
                preview: data.preview ?? null,
              }
            : item
        )
      );
    } catch {
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? { ...item, loading: false, error: "Error de red al analizar el archivo." }
            : item
        )
      );
    }
  }

  function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setStatusBanner(null);
    const newItems: QueuedFileItem[] = Array.from(fileList).map((file) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      loading: true,
      error: null,
      selectedAccountId: "",
      detectedAccount: null,
      preview: null,
      committed: false,
      committing: false,
      commitMessage: null,
    }));

    setQueue((prev) => [...newItems, ...prev]);
    for (const item of newItems) {
      void analyzeFile(item.localId, item.file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function commitItem(item: QueuedFileItem) {
    if (!item.selectedAccountId || !item.preview || item.preview.newRows.length === 0) return;

    setQueue((prev) =>
      prev.map((q) => (q.localId === item.localId ? { ...q, committing: true, error: null } : q))
    );

    try {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: item.selectedAccountId,
          fileName: item.file.name,
          newRows: item.preview.newRows,
          previousBalanceCents: item.preview.previousBalanceCents,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, committing: false, error: data.error || "No se pudo guardar." }
              : q
          )
        );
        return;
      }

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                committing: false,
                committed: true,
                commitMessage: `Guardado con éxito (${item.preview!.newRows.length} movimientos nuevos).`,
              }
            : q
        )
      );
      await loadAdminData();
    } catch {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, committing: false, error: "Error de conexión al guardar." }
            : q
        )
      );
    }
  }

  async function commitAllCleanReady() {
    const readyItems = queue.filter(
      (q) =>
        !q.committed &&
        !q.loading &&
        !q.committing &&
        q.selectedAccountId &&
        q.preview &&
        (q.preview.status === "initial" || q.preview.status === "ready") &&
        q.preview.newRows.length > 0
    );
    for (const item of readyItems) {
      await commitItem(item);
    }
  }

  // ==================== UNDO ====================
  async function handleUndo(account: AccountSummary) {
    if (!account.lastBatch) return;
    const confirmed = window.confirm(
      `¿Deshacer la última carga de "${account.name}"?\n\nArchivo: ${account.lastBatch.fileName}\nMovimientos a eliminar: ${account.lastBatch.rowCount}`
    );
    if (!confirmed) return;

    setStatusBanner(null);
    const res = await fetch("/api/import/undo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: account.id, force: false }),
    });
    const data = await res.json();

    if (data.requiresConfirmation) {
      const forceConfirm = window.confirm(
        `${data.message}\n\nPresiona Aceptar solo si estás seguro de eliminar esa carga junto con sus notas.`
      );
      if (!forceConfirm) return;
      const res2 = await fetch("/api/import/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, force: true }),
      });
      const data2 = await res2.json();
      setStatusBanner({
        type: data2.undone ? "ok" : "error",
        text: data2.message || "Operación completada.",
      });
      await loadAdminData();
      return;
    }

    setStatusBanner({
      type: data.undone ? "ok" : "error",
      text: data.message || data.error || "Operación completada.",
    });
    await loadAdminData();
  }

  // ==================== ACCOUNTS CRUD ====================
  function startEditAccount(acc: AccountSummary) {
    setEditingAccountId(acc.id);
    setEditForm({
      name: acc.name,
      type: acc.type,
      color: acc.color,
      fileCode: acc.fileCode,
    });
  }

  async function saveEditAccount(id: string) {
    setStatusBanner(null);
    const res = await fetch(`/api/accounts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setStatusBanner({ type: "error", text: d.error || "Error al actualizar cuenta." });
      return;
    }
    setEditingAccountId(null);
    setStatusBanner({ type: "ok", text: "Cuenta actualizada correctamente." });
    await loadAdminData();
  }

  async function createNewAccount(e: React.FormEvent) {
    e.preventDefault();
    setStatusBanner(null);
    const res = await fetch("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newAccForm),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setStatusBanner({ type: "error", text: d.error || "Error al crear cuenta." });
      return;
    }
    setNewAccForm({ name: "", type: "ahorro", color: "#1D4ED8", fileCode: "" });
    setShowNewAccount(false);
    setStatusBanner({ type: "ok", text: "Nueva cuenta creada." });
    await loadAdminData();
  }

  async function removeAccount(acc: AccountSummary) {
    const ok = window.confirm(
      `¿Eliminar la cuenta "${acc.name}"?\n\nSe borrarán también sus ${acc.transactionCount} movimientos y notas. Esta acción no se puede deshacer.`
    );
    if (!ok) return;
    const res = await fetch(`/api/accounts/${acc.id}`, { method: "DELETE" });
    if (res.ok) {
      setStatusBanner({ type: "ok", text: `Cuenta "${acc.name}" eliminada.` });
      await loadAdminData();
    }
  }

  // ==================== SECURITY ====================
  async function saveSecurity(e: React.FormEvent) {
    e.preventDefault();
    if (!newPin.trim() && !newAdminPassword.trim()) return;
    setSavingSecurity(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPin: newPin.trim() || undefined,
          newAdminPassword: newAdminPassword.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({ type: "error", text: data.error || "Error al guardar seguridad." });
        return;
      }
      setNewPin("");
      setNewAdminPassword("");
      setStatusBanner({ type: "ok", text: "Claves actualizadas correctamente." });
      await loadAdminData();
    } finally {
      setSavingSecurity(false);
    }
  }

  // ==================== RENDER ====================
  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-xl font-bold text-slate-700">Verificando acceso...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">Panel Administrador</h1>
              <p className="text-sm text-slate-600">Carga de cortes .xlsx y configuración</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="admin-pass"
                className="block text-sm font-bold text-slate-700 mb-1.5"
              >
                Contraseña de administrador
              </label>
              <input
                id="admin-pass"
                type="password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ingresa tu contraseña"
                className="w-full h-12 rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none px-4 text-lg"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-700"
              />
              Recordar sesión en este dispositivo (30 días)
            </label>

            {loginError && (
              <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-sm font-semibold text-red-800">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full h-12 rounded-xl bg-blue-800 hover:bg-blue-900 text-white font-bold text-lg shadow-sm transition disabled:opacity-60"
            >
              {loggingIn ? "Entrando..." : "Entrar al Panel"}
            </button>
          </form>

          {!hasCustomAdminPassword && (
            <div className="mt-5 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
              <strong>Primer ingreso:</strong> la contraseña inicial es{" "}
              <code className="font-bold">admin1234</code> (y el PIN de la tablet es{" "}
              <code className="font-bold">1234</code>). Puedes cambiarlos en la pestaña{" "}
              <em>Seguridad</em>.
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-200 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver a la vista de la tablet
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const readyToCommitCount = queue.filter(
    (q) =>
      !q.committed &&
      !q.loading &&
      !q.committing &&
      q.selectedAccountId &&
      q.preview &&
      (q.preview.status === "initial" || q.preview.status === "ready") &&
      q.preview.newRows.length > 0
  ).length;

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* Cabecera Admin */}
      <header className="bg-slate-900 text-white px-4 md:px-8 py-4 shadow-md">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-7 h-7 text-emerald-400" />
            <div>
              <h1 className="text-xl md:text-2xl font-extrabold">Panel Administrador</h1>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Database className="w-3.5 h-3.5" />
                <span>
                  {storageMode === "neon"
                    ? "Conectado a Neon PostgreSQL (nube)"
                    : "Base de datos local (.data/cortesbv-db.json)"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-sm font-bold transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Vista Tablet
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600/90 hover:bg-red-700 px-4 py-2 text-sm font-bold transition"
            >
              <LogOut className="w-4 h-4" />
              Salir
            </button>
          </div>
        </div>
      </header>

      {/* Navegación por pestañas */}
      <nav className="bg-white border-b border-slate-200 px-4 md:px-8">
        <div className="max-w-6xl mx-auto flex flex-wrap gap-1 py-2">
          {(
            [
              { id: "upload", label: "Subir Cortes (.xlsx)", icon: Upload },
              { id: "history", label: "Deshacer y Cargas", icon: History },
              { id: "accounts", label: "Cuentas y Colores", icon: Palette },
              { id: "security", label: "Seguridad y Respaldo", icon: Settings },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setStatusBanner(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm md:text-base font-bold transition ${
                activeTab === id
                  ? "bg-blue-800 text-white shadow-xs"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 md:px-8 mt-6 space-y-6">
        {statusBanner && (
          <div
            className={`rounded-2xl border-2 px-5 py-3.5 text-base font-bold flex items-center justify-between ${
              statusBanner.type === "ok"
                ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                : "bg-red-50 border-red-300 text-red-900"
            }`}
          >
            <span>{statusBanner.text}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-sm underline ml-4"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* ==================== TAB 1: SUBIR CORTES ==================== */}
        {activeTab === "upload" && (
          <div className="space-y-6">
            {/* Zona de arrastre / selección */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              className={`rounded-3xl border-3 border-dashed p-8 text-center transition ${
                isDragging
                  ? "border-blue-600 bg-blue-50"
                  : "border-slate-300 bg-white hover:border-blue-500"
              }`}
            >
              <FileSpreadsheet className="w-12 h-12 text-blue-700 mx-auto mb-3" />
              <h2 className="text-xl md:text-2xl font-extrabold text-slate-900">
                Sube uno o varios cortes del banco (.xlsx)
              </h2>
              <p className="mt-1.5 text-slate-600 max-w-xl mx-auto">
                La app detecta la cuenta automáticamente por su código en el nombre del archivo
                (ej. <code className="font-bold text-slate-900">A33</code>), valida los saldos y
                agrega solo los movimientos nuevos sin tocar las notas de ella.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  multiple
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-2xl bg-blue-800 hover:bg-blue-900 text-white px-6 py-3.5 text-base font-bold shadow-sm transition"
                >
                  <Upload className="w-5 h-5" />
                  Seleccionar archivos .xlsx
                </button>

                {readyToCommitCount > 1 && (
                  <button
                    type="button"
                    onClick={() => void commitAllCleanReady()}
                    className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3.5 text-base font-bold shadow-sm transition"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    Guardar todos los listos ({readyToCommitCount})
                  </button>
                )}
              </div>

              {/* Recordatorio rápido de códigos */}
              <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs">
                {accounts.map((acc) => (
                  <span
                    key={acc.id}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    <span>{acc.fileCode || "Sin código"}</span>
                    <span className="opacity-85">→ {acc.name}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Cola de archivos analizados */}
            {queue.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-slate-800">
                    Vista previa de archivos ({queue.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-sm font-semibold text-slate-600 hover:text-slate-900 underline"
                  >
                    Limpiar lista
                  </button>
                </div>

                {queue.map((item) => {
                  const preview = item.preview;
                  const targetAcc = accounts.find((a) => a.id === item.selectedAccountId);

                  return (
                    <div
                      key={item.localId}
                      className="rounded-2xl bg-white border-2 border-slate-200 p-5 shadow-xs space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                            <span className="font-extrabold text-lg text-slate-900">
                              {item.file.name}
                            </span>
                          </div>
                          {item.loading && (
                            <p className="text-sm text-blue-700 font-semibold mt-1">
                              Analizando archivo y verificando saldos...
                            </p>
                          )}
                        </div>

                        {/* Selector de cuenta (autodetectada o manual) */}
                        <div className="flex items-center gap-2">
                          <label className="text-sm font-bold text-slate-700">Cuenta:</label>
                          <select
                            disabled={item.committed || item.loading}
                            value={item.selectedAccountId}
                            onChange={(e) => {
                              const accId = e.target.value;
                              setQueue((prev) =>
                                prev.map((q) =>
                                  q.localId === item.localId
                                    ? { ...q, selectedAccountId: accId }
                                    : q
                                )
                              );
                              if (accId) {
                                void analyzeFile(item.localId, item.file, accId);
                              }
                            }}
                            className="rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-bold bg-slate-50"
                          >
                            <option value="">— Elegir cuenta —</option>
                            {accounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name} ({acc.fileCode || "sin código"})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {item.error && (
                        <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-sm font-bold text-red-900">
                          {item.error}
                        </div>
                      )}

                      {!item.loading && !item.error && !item.selectedAccountId && (
                        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm font-semibold text-amber-950">
                          No se reconoció ningún código de cuenta en el nombre{" "}
                          <strong>{item.file.name}</strong>. Selecciona la cuenta arriba para ver
                          el acoplamiento.
                        </div>
                      )}

                      {preview && !item.committed && (
                        <div className="space-y-3">
                          <div
                            className={`rounded-xl px-4 py-3 text-sm font-bold flex items-start gap-2.5 ${
                              preview.status === "ready" || preview.status === "initial"
                                ? "bg-emerald-50 border border-emerald-300 text-emerald-900"
                                : preview.status === "up_to_date"
                                  ? "bg-slate-100 border border-slate-300 text-slate-800"
                                  : "bg-amber-50 border-2 border-amber-400 text-amber-950"
                            }`}
                          >
                            {preview.status === "gap_warning" ? (
                              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                            )}
                            <div className="space-y-1">
                              <div>{preview.message}</div>
                              {preview.warnings.map((w, i) => (
                                <div key={i} className="font-normal text-amber-900">
                                  • {w}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Métricas del corte */}
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <div className="text-slate-500 font-semibold">Nuevos</div>
                              <div className="text-xl font-black text-slate-900">
                                {preview.newRows.length}
                              </div>
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <div className="text-slate-500 font-semibold">Ya guardados</div>
                              <div className="text-xl font-bold text-slate-700">
                                {preview.skippedExistingCount}
                              </div>
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <div className="text-slate-500 font-semibold">Fechas nuevas</div>
                              <div className="text-base font-bold text-slate-900">
                                {preview.firstNewDate
                                  ? `${formatDateDisplay(preview.firstNewDate)} → ${formatDateDisplay(preview.lastNewDate)}`
                                  : "—"}
                              </div>
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <div className="text-slate-500 font-semibold">Saldo nuevo</div>
                              <div className="text-xl font-black text-slate-900 tabular-nums">
                                {preview.newBalanceCents !== null
                                  ? formatAmount(preview.newBalanceCents)
                                  : "—"}
                              </div>
                            </div>
                          </div>

                          {/* Vista rápida de primeras/últimas filas nuevas */}
                          {preview.newRows.length > 0 && (
                            <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                              <summary className="cursor-pointer text-sm font-bold text-slate-700">
                                Ver detalle de los {preview.newRows.length} movimientos nuevos
                              </summary>
                              <div className="mt-3 overflow-x-auto max-h-60 overflow-y-auto">
                                <table className="w-full text-xs md:text-sm text-left">
                                  <thead className="border-b border-slate-300 text-slate-600">
                                    <tr>
                                      <th className="py-1.5 pr-3">Fecha</th>
                                      <th className="py-1.5 pr-3">Descripción</th>
                                      <th className="py-1.5 pr-3 text-right">Débito</th>
                                      <th className="py-1.5 pr-3 text-right">Crédito</th>
                                      <th className="py-1.5 text-right">Saldo</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {[...preview.newRows].reverse().map((r, i) => (
                                      <tr key={i}>
                                        <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">
                                          {formatDateDisplay(r.txDate)}
                                        </td>
                                        <td className="py-1.5 pr-3">{r.description}</td>
                                        <td className="py-1.5 pr-3 text-right text-red-700 font-semibold tabular-nums">
                                          {formatAmount(r.debitoCents, true)}
                                        </td>
                                        <td className="py-1.5 pr-3 text-right text-emerald-700 font-semibold tabular-nums">
                                          {formatAmount(r.creditoCents, true)}
                                        </td>
                                        <td className="py-1.5 text-right font-bold tabular-nums">
                                          {formatAmount(r.saldoCents)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </details>
                          )}

                          {/* Botón confirmar */}
                          {preview.newRows.length > 0 && targetAcc && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={item.committing}
                                onClick={() => void commitItem(item)}
                                className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm md:text-base font-extrabold text-white shadow-sm transition disabled:opacity-50 ${
                                  preview.status === "gap_warning"
                                    ? "bg-amber-700 hover:bg-amber-800"
                                    : "bg-emerald-700 hover:bg-emerald-800"
                                }`}
                              >
                                <CheckCircle2 className="w-5 h-5" />
                                {item.committing
                                  ? "Guardando..."
                                  : preview.status === "gap_warning"
                                    ? `Forzar carga en ${targetAcc.name}`
                                    : `Confirmar y guardar en ${targetAcc.name}`}
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {item.committed && (
                        <div className="rounded-xl bg-emerald-100 border border-emerald-400 px-4 py-3 text-sm font-extrabold text-emerald-950 flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                          <span>
                            {targetAcc ? `${targetAcc.name}: ` : ""}
                            {item.commitMessage}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: DESHACER Y CARGAS ==================== */}
        {activeTab === "history" && (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-xl font-extrabold text-slate-900">
                Estado actual y botón Deshacer última carga
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-2xl bg-white border-2 border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-4 h-12 rounded-full shrink-0"
                          style={{ backgroundColor: acc.color }}
                        />
                        <div>
                          <div className="font-extrabold text-lg text-slate-900">{acc.name}</div>
                          <div className="text-xs font-bold uppercase text-slate-500">
                            {acc.type} · Código: {acc.fileCode || "—"} · {acc.transactionCount}{" "}
                            movimientos
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-500">Último saldo</div>
                        <div className="text-xl font-black text-slate-900 tabular-nums">
                          {acc.latestBalanceCents !== null
                            ? formatAmount(acc.latestBalanceCents)
                            : "—"}
                        </div>
                      </div>
                    </div>

                    {acc.lastBatch ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs md:text-sm text-slate-700">
                          <div className="font-bold text-slate-900">
                            Última carga: {acc.lastBatch.fileName}
                          </div>
                          <div>
                            +{acc.lastBatch.rowCount} filas ·{" "}
                            {formatDateTimeShort(acc.lastBatch.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleUndo(acc)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-300 text-red-800 px-3.5 py-2 text-sm font-bold transition"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Deshacer última carga
                        </button>
                      </div>
                    ) : (
                      <div className="text-sm text-slate-500 italic">
                        Todavía no se ha subido ningún corte a esta cuenta.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Historial completo de cargas */}
            <section className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-lg font-extrabold text-slate-900">Historial de cargas</h3>
              </div>
              {batches.length === 0 ? (
                <div className="p-6 text-slate-500 text-sm">Aún no hay cargas registradas.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-3 px-4">Fecha carga</th>
                        <th className="py-3 px-4">Cuenta</th>
                        <th className="py-3 px-4">Archivo</th>
                        <th className="py-3 px-4 text-right">Filas</th>
                        <th className="py-3 px-4">Rango fechas</th>
                        <th className="py-3 px-4 text-right">Saldo final</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {batches.map((b) => {
                        const acc = accounts.find((a) => a.id === b.accountId);
                        return (
                          <tr key={b.id}>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {formatDateTimeShort(b.createdAt)}
                            </td>
                            <td className="py-3 px-4 font-bold">
                              {acc ? acc.name : b.accountId}
                            </td>
                            <td className="py-3 px-4">{b.fileName}</td>
                            <td className="py-3 px-4 text-right font-bold">{b.rowCount}</td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {b.firstDate
                                ? `${formatDateDisplay(b.firstDate)} → ${formatDateDisplay(b.lastDate)}`
                                : "—"}
                            </td>
                            <td className="py-3 px-4 text-right font-bold tabular-nums">
                              {b.newBalanceCents !== null
                                ? formatAmount(b.newBalanceCents)
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== TAB 3: CUENTAS, APODOS Y COLORES ==================== */}
        {activeTab === "accounts" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Cuentas bancarias (apodos, colores y códigos)
                </h2>
                <p className="text-sm text-slate-600">
                  Configura el código que pones en el nombre del archivo (ej.{" "}
                  <strong>A33</strong>) para que se reconozca automáticamente al subir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewAccount((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-800 hover:bg-blue-900 text-white px-4 py-2.5 text-sm font-bold"
              >
                <Plus className="w-4 h-4" />
                Agregar cuenta
              </button>
            </div>

            {showNewAccount && (
              <form
                onSubmit={createNewAccount}
                className="rounded-2xl bg-white border-2 border-blue-300 p-5 space-y-4 shadow-xs"
              >
                <h3 className="font-extrabold text-slate-900">Nueva cuenta</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Apodo (lo que ve ella)
                    </label>
                    <input
                      required
                      value={newAccForm.name}
                      onChange={(e) => setNewAccForm({ ...newAccForm, name: e.target.value })}
                      placeholder="Ej: Ahorro Pensión"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Tipo</label>
                    <select
                      value={newAccForm.type}
                      onChange={(e) =>
                        setNewAccForm({ ...newAccForm, type: e.target.value as AccountType })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="ahorro">Ahorro</option>
                      <option value="corriente">Corriente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Código en nombre de archivo
                    </label>
                    <input
                      value={newAccForm.fileCode}
                      onChange={(e) =>
                        setNewAccForm({
                          ...newAccForm,
                          fileCode: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="Ej: A33"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">Color</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCOUNT_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setNewAccForm({ ...newAccForm, color: c.hex })}
                        className={`w-9 h-9 rounded-full border-3 transition ${
                          newAccForm.color === c.hex
                            ? "border-slate-950 scale-110"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewAccount(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-700 text-white px-5 py-2 text-sm font-bold"
                  >
                    Crear cuenta
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {accounts.map((acc) => {
                const isEditing = editingAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs"
                  >
                    {isEditing ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Apodo
                            </label>
                            <input
                              value={editForm.name}
                              onChange={(e) =>
                                setEditForm({ ...editForm, name: e.target.value })
                              }
                              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Tipo
                            </label>
                            <select
                              value={editForm.type}
                              onChange={(e) =>
                                setEditForm({
                                  ...editForm,
                                  type: e.target.value as AccountType,
                                })
                              }
                              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold"
                            >
                              <option value="ahorro">Ahorro</option>
                              <option value="corriente">Corriente</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Código archivo (ej. A33)
                            </label>
                            <input
                              value={editForm.fileCode}
                              onChange={(e) =>
                                setEditForm({
                                  ...editForm,
                                  fileCode: e.target.value.toUpperCase(),
                                })
                              }
                              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base font-bold uppercase"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-2">
                            Color de tarjeta
                          </label>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {ACCOUNT_COLOR_PRESETS.map((c) => (
                              <button
                                key={c.hex}
                                type="button"
                                onClick={() => setEditForm({ ...editForm, color: c.hex })}
                                className={`w-9 h-9 rounded-full border-3 transition ${
                                  editForm.color === c.hex
                                    ? "border-slate-950 scale-110"
                                    : "border-transparent"
                                }`}
                                style={{ backgroundColor: c.hex }}
                                title={c.name}
                              />
                            ))}
                            <input
                              type="color"
                              value={editForm.color}
                              onChange={(e) =>
                                setEditForm({ ...editForm, color: e.target.value })
                              }
                              className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer"
                              title="Otro color"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingAccountId(null)}
                            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => void saveEditAccount(acc.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 text-sm font-bold"
                          >
                            <Save className="w-4 h-4" />
                            Guardar cambios
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div
                            className="w-12 h-12 rounded-2xl text-white font-extrabold flex items-center justify-center text-sm shadow-xs"
                            style={{ backgroundColor: acc.color }}
                          >
                            {acc.fileCode || "—"}
                          </div>
                          <div>
                            <div className="text-lg font-extrabold text-slate-900">
                              {acc.name}
                            </div>
                            <div className="text-sm text-slate-600">
                              {acc.type === "ahorro" ? "Ahorro" : "Cuenta Corriente"} · Código
                              archivo: <strong>{acc.fileCode || "(sin asignar)"}</strong> ·{" "}
                              {acc.transactionCount} movimientos
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditAccount(acc)}
                            className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 px-4 py-2 text-sm font-bold"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeAccount(acc)}
                            className="rounded-xl bg-red-50 hover:bg-red-100 text-red-700 p-2"
                            title="Eliminar cuenta"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: SEGURIDAD Y RESPALDO ==================== */}
        {activeTab === "security" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <form
              onSubmit={saveSecurity}
              className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-6 h-6 text-blue-800" />
                <h2 className="text-xl font-extrabold text-slate-900">Claves de acceso</h2>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  Nuevo PIN de la tablet (4 dígitos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder={hasCustomPin ? "Dejar vacío para no cambiar" : "Actual: 1234"}
                  className="w-full rounded-xl border-2 border-slate-300 px-4 py-2.5 text-lg font-bold tracking-widest"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  Nueva contraseña de administrador
                </label>
                <input
                  type="password"
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  placeholder={
                    hasCustomAdminPassword
                      ? "Dejar vacío para no cambiar"
                      : "Actual: admin1234"
                  }
                  className="w-full rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base"
                />
              </div>

              <button
                type="submit"
                disabled={savingSecurity || (!newPin && !newAdminPassword)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-800 hover:bg-blue-900 text-white px-5 py-3 text-sm font-bold disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingSecurity ? "Guardando..." : "Guardar nuevas claves"}
              </button>
            </form>

            <div className="rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xs flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <Download className="w-6 h-6 text-emerald-700" />
                  <h2 className="text-xl font-extrabold text-slate-900">Respaldo completo</h2>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Descarga en cualquier momento una copia completa en formato JSON con todas las
                  cuentas, el historial de movimientos y todas las notas escritas por ella.
                </p>
              </div>

              <a
                href="/api/backup"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3.5 text-base font-bold transition"
              >
                <Download className="w-5 h-5" />
                Descargar respaldo completo (.json)
              </a>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
