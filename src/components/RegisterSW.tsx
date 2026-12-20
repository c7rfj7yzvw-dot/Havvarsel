"use client";

import { useEffect } from "react";
import { withBasePath } from "@/lib/base-path";

export function RegisterSW() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const swUrl = withBasePath("/sw.js");
    const scope = withBasePath("/");
    navigator.serviceWorker.register(swUrl, { scope }).catch(() => undefined);
  }, []);
  return null;
}
