import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function OldQuestionsPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Old Questions</h1>
          <Badge>Coming soon</Badge>
        </div>
        <p className="text-[15px] text-muted-foreground">
          Filter real past-paper questions by year, lesson, and marks.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
            <FileText className="h-5 w-5" />
            <CardTitle>Coming soon</CardTitle>
          </div>
          <CardDescription>
            Only verified real past exam papers will be added here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            This archive will be enabled in Step 7 after verification.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
