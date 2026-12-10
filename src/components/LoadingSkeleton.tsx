export function LoadingSkeleton() {
  return (
    <section
      aria-label="Loading video preview"
      aria-busy="true"
      className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden animate-pulse"
    >
      <div className="p-5 sm:p-6 border-b border-[#1E2636] grid grid-cols-1 md:grid-cols-[300px_1fr] gap-5 items-center">
        <div className="aspect-video w-full rounded-lg bg-[#1A2333]" />
        <div className="space-y-3">
          <div className="h-6 w-4/5 rounded bg-[#1A2333]" />
          <div className="h-5 w-2/5 rounded bg-[#1A2333]" />
          <div className="h-10 w-52 rounded-lg bg-[#1A2333] pt-2" />
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-3">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="h-16 w-full rounded-lg bg-[#161E2E] border border-[#1E2636]"
          />
        ))}
      </div>
    </section>
  );
}
