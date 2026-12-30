export const PageLoader = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 p-8">
    <span className="loading loading-spinner loading-md text-primary" />
    <span className="text-xs font-medium text-base-content/50 tracking-wide">Loading...</span>
  </div>
);

export const CardGridSkeleton = ({ count = 6 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="rounded-2xl bg-base-100 border border-base-200 p-4 space-y-3"
      >
        <div className="flex items-center gap-3">
          <div className="skeleton w-10 h-10 rounded-xl shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-3/4 rounded" />
            <div className="skeleton h-3 w-1/2 rounded" />
          </div>
        </div>
        <div className="skeleton h-3 w-full rounded" />
      </div>
    ))}
  </div>
);

export const TableSkeleton = ({ rows = 5 }) => (
  <div className="space-y-2 p-4">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="skeleton h-11 w-full rounded-xl" />
    ))}
  </div>
);
