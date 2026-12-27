"use client";

import * as React from "react";
import { MapPinned } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const MAP_TABS = ["World", "India", "Rivers", "Tamil Nadu"] as const;

export default function MapsPage() {
  const [selectedMap, setSelectedMap] = React.useState<(typeof MAP_TABS)[number]>("World");

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Maps</h1>
          <Badge>Coming soon</Badge>
        </div>
        <p className="text-[15px] text-muted-foreground">
          Separate World, India, Rivers, and Tamil Nadu maps with Learn and Mark the Location modes.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {MAP_TABS.map((tab) => (
          <Button
            key={tab}
            variant={selectedMap === tab ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedMap(tab)}
          >
            {tab}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <MapPinned className="h-5 w-5" />
            <CardTitle>{selectedMap} map — Coming soon</CardTitle>
          </div>
          <CardDescription>
            Textbook map points and interactive Learn / Mark the Location modes will appear here once
            populated in Step 7.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Based on Tamil Nadu 10th Social Science textbook maps.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
