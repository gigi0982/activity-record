export default function SiteLoading() {
  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5">
      <div className="mb-4 h-24 animate-pulse rounded-xl bg-white shadow-sm" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }, (_, index) => (
          <div key={index} className="h-20 animate-pulse rounded-xl bg-white shadow-sm" />
        ))}
      </div>
    </div>
  );
}
