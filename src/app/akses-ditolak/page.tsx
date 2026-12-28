"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function AccessDeniedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-mint-canvas p-5">
      <Card className="flex max-w-md flex-col items-center gap-4 p-8 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-700">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold text-purple">Akses Ditolak</h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Anda tidak memiliki izin untuk membuka project ini. Jika menurut Anda ini keliru, hubungi Project Owner untuk meminta akses.
          </p>
        </div>
        <Link href="/dashboard" className="w-full">
          <Button variant="secondary" size="lg" className="w-full">
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard
          </Button>
        </Link>
      </Card>
    </div>
  );
}
