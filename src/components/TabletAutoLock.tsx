"use client";

import { useEffect } from "react";

interface TabletAutoLockProps {
  enabled: boolean;
  onLock: () => void;
}

/**
 * Bloquea la vista de la tablet automáticamente cuando el usuario
 * cambia de aplicación, minimiza el navegador o apaga la pantalla.
 */
export function TabletAutoLock({ enabled, onLock }: TabletAutoLockProps) {
  useEffect(() => {
    if (!enabled) return;

    function lockNow() {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("cortesbv_tab_unlocked");
      }
      // sendBeacon garantiza que la petición salga incluso si el navegador se suspende
      try {
        const blob = new Blob([JSON.stringify({ scope: "tablet" })], {
          type: "application/json",
        });
        navigator.sendBeacon?.("/api/auth/logout", blob);
      } catch {
        void fetch("/api/auth/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scope: "tablet" }),
          keepalive: true,
        }).catch(() => {});
      }
      onLock();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        lockNow();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, onLock]);

  return null;
}
