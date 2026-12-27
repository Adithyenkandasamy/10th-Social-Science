import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function TimelinePage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Timeline</h1>
          <Badge>Coming soon</Badge>
        </div>
        <p className="text-[15px] text-muted-foreground">
          Years and historical events in order, filtered by lesson.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <CalendarClock className="h-5 w-5" />
            <CardTitle>Coming soon</CardTitle>
          </div>
          <CardDescription>
            The global Timeline tab will appear here once lessons are verified and linked. For now,
            use the Timeline inside each verified lesson&apos;s Remember tab.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Scheduled for Step 7 of the build plan.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
