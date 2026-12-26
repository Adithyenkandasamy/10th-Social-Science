import { CalendarClock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function TimelinePage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Timeline</h1>
        <p className="text-[15px] text-muted-foreground">
          Years and historical events in order, filtered by lesson.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <CalendarClock className="h-5 w-5" />
            <CardTitle>No verified timeline events yet</CardTitle>
          </div>
          <CardDescription>
            Timeline entries are added only after textbook lessons are extracted and verified.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            History Lesson 1 extraction begins in Step 2, and the interactive Timeline tab will be
            completed in Step 7.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
