"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function ProgressBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeCountRef = useRef(0);

  const start = () => {
    if (hideRef.current) clearTimeout(hideRef.current);
    setVisible(true);
    setProgress((p) => (p > 15 && p < 90 ? p : 18));
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setProgress((p) => {
        if (p >= 90) return 90;
        return p + Math.max(1, (90 - p) * 0.14);
      });
    }, 180);
  };

  const done = () => {
    if (activeCountRef.current > 0) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setProgress(100);
    if (hideRef.current) clearTimeout(hideRef.current);
    hideRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 260);
  };

  // Finish progress when App Router finishes navigation
  useEffect(() => {
    activeCountRef.current = Math.max(0, activeCountRef.current - 1);
    done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // Trigger progress immediately on internal link click & API fetch()
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (anchor.target && anchor.target !== "_self") return;
      try {
        const dest = new URL(href, window.location.href);
        if (dest.origin === window.location.origin) {
          // Only start if navigating to a different route/query
          if (dest.pathname !== window.location.pathname || dest.search !== window.location.search) {
            activeCountRef.current += 1;
            start();
          }
        } else if (href.startsWith("/api/")) {
          activeCountRef.current += 1;
          start();
        }
      } catch {
        // ignore invalid href
      }
    };

    const origFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const urlStr = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : (args[0] as Request).url;
      const isApi = urlStr.includes("/api/") && !urlStr.includes("/api/auth/me");
      if (isApi) {
        activeCountRef.current += 1;
        start();
      }
      try {
        return await origFetch(...args);
      } finally {
        if (isApi) {
          activeCountRef.current = Math.max(0, activeCountRef.current - 1);
          done();
        }
      }
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.fetch = origFetch;
      if (timerRef.current) clearInterval(timerRef.current);
      if (hideRef.current) clearTimeout(hideRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3.5px] bg-transparent" aria-hidden="true">
      <div
        className="h-full bg-gradient-to-r from-purple via-[#7c3aed] to-mango shadow-[0_0_10px_rgba(255,166,43,0.75)] transition-all duration-200 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

export function TopProgressBar() {
  return (
    <Suspense fallback={null}>
      <ProgressBarInner />
    </Suspense>
  );
}
