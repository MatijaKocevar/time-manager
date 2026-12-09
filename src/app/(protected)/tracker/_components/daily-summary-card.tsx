"use client"

import { useDailySummary } from "../_hooks/use-daily-summary"
import { formatHoursMinutes } from "@/app/(protected)/hours/_utils/time-helpers"
import { useTimeSheetsStore } from "@/app/(protected)/time-sheets/_stores/time-sheets-store"
import { startOfDay } from "@/lib/date-utils"
import type { DailySummaryData } from "../_types/tracker-display.types"

interface DailySummaryCardProps {
    initialData: DailySummaryData
    translations: {
        title: string
        work: string
        break: string
        private: string
        overtimeUse: string
    }
}

type SummaryType = "WORK" | "BREAK" | "PRIVATE" | "OVERTIME_USE"

export function DailySummaryCard({ initialData, translations }: DailySummaryCardProps) {
    const { totals } = useDailySummary(initialData)
    const openDayEntriesDialog = useTimeSheetsStore((state) => state.openDayEntriesDialog)

    const handleTypeClick = (type: SummaryType) => {
        const today = startOfDay(new Date())
        openDayEntriesDialog(today.toISOString(), type)
    }

    const items: Array<{ type: SummaryType; label: string }> = [
        { type: "WORK", label: translations.work },
        { type: "BREAK", label: translations.break },
        { type: "PRIVATE", label: translations.private },
        { type: "OVERTIME_USE", label: translations.overtimeUse },
    ]

    return (
        <div>
            <label className="text-sm font-medium mb-2 block">{translations.title}</label>
            <div className="bg-muted rounded-lg p-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {items.map((item) => (
                        <div
                            key={item.type}
                            className="flex flex-col items-center gap-2 cursor-pointer hover:bg-muted/50 rounded-lg p-2 transition-colors"
                            onClick={() => handleTypeClick(item.type)}
                        >
                            <span className="text-sm text-muted-foreground font-medium">
                                {item.label}
                            </span>
                            <span className="text-2xl font-bold tabular-nums">
                                {formatHoursMinutes(totals[item.type])}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
