import { Suspense } from "react";
import LuckyDrawApp from "@/components/draw/LuckyDrawApp";

function BootScreen() {
  return (
    <main className="flex h-dvh items-center justify-center bg-[#081931] text-[#f6eee5]">
      <p className="text-lg">กำลังเปิดเวทีจับฉลาก…</p>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<BootScreen />}>
      <LuckyDrawApp />
    </Suspense>
  );
}
