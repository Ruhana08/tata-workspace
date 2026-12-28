export default function Loading() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 py-16">
      <div className="relative h-11 w-11">
        <div className="absolute inset-0 rounded-full border-[3.5px] border-purple-soft" />
        <div className="absolute inset-0 animate-spin rounded-full border-[3.5px] border-transparent border-t-purple border-r-mango" />
      </div>
      <p className="text-xs font-semibold text-purple">Sebentar ya, lagi memuat data...</p>
    </div>
  );
}
