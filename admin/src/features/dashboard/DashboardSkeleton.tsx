import { Skeleton, SkeletonChart } from "@madrasha/shared-ui/src/components/ui/Skeleton";
import StatTile from "@madrasha/shared-ui/src/components/ui/StatTile";
import Card from "@madrasha/shared-ui/src/components/ui/Card";

/*
 * ড্যাশবোর্ডের একমাত্র লোডিং ছবি। রিফ্রেশে বুট শেল (AdminShellSkeleton),
 * পেজ chunk-এর Suspense fallback আর প্রথম /dashboard ডেটা আসা পর্যন্ত -
 * তিন ধাপেই এটাই দেখায়, তাই skeleton → skeleton বদল চোখে পড়ে না।
 * কোনো লেখা নেই (UI ফন্ট তখনো লোড হতে পারে)। হালকা রাখা হয়েছে যাতে
 * router/shell থেকে static import করা যায়।
 */

function SectionHead() {
  return (
    <div className="flex items-center gap-2">
      <Skeleton className="h-3.5 w-3.5 shrink-0 rounded" />
      <Skeleton className="h-3 w-28" />
      <span aria-hidden="true" className="h-px min-w-0 flex-1 bg-slate-200/70 dark:bg-slate-800" />
    </div>
  );
}

function Tiles({ count }: { count: number }) {
  return (
    <div className={`grid grid-cols-2 gap-2.5 ${count === 4 ? "lg:grid-cols-4" : ""}`}>
      {Array.from({ length: count }).map((_, i) => (
        <StatTile key={i} label="" value="" loading size="sm" />
      ))}
    </div>
  );
}

function CardHead() {
  return (
    <div className="mb-4 space-y-2">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-3.5 w-56 max-w-full" />
    </div>
  );
}

function ChartBox() {
  return (
    <Card>
      <CardHead />
      <SkeletonChart className="h-48" />
    </Card>
  );
}

function ListCard({ rows }: { rows: number }) {
  return (
    <Card>
      <CardHead />
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-xl" />
        ))}
      </div>
    </Card>
  );
}

export default function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-busy="true">
      <div className="grid items-start gap-6 xl:grid-cols-4">
        <div className="min-w-0 space-y-4 xl:col-span-3">
          {[4, 4, 2, 4].map((count, i) => (
            <section key={i} className="min-w-0 space-y-2">
              <SectionHead />
              <Tiles count={count} />
            </section>
          ))}

          <div className="xl:hidden">
            <ListCard rows={3} />
          </div>

          <section className="min-w-0 space-y-4">
            <SectionHead />
            <ListCard rows={2} />
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartBox />
              <ChartBox />
            </div>
          </section>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-1">
          <div className="hidden xl:block">
            <ListCard rows={3} />
          </div>
          <ListCard rows={3} />
          <ListCard rows={4} />
        </div>
      </div>
    </div>
  );
}
