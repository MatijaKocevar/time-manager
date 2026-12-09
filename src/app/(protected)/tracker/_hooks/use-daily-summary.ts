"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { getTodayTimeSummary } from "../_actions/tracker-actions"
import { unionSeconds } from "@/lib/request-hour-type"
import { trackerKeys } from "../_constants/query-keys"
import type { DailySummaryData } from "../_types/tracker-display.types"

const SUMMARY_TYPES = ["WORK", "BREAK", "PRIVATE", "OVERTIME_USE"] as const

export function useDailySummary(initialData: DailySummaryData) {
    const [now, setNow] = useState(() => Date.now())

    const { data, isLoading, error } = useQuery({
        queryKey: trackerKeys.dailySummary(),
        queryFn: () => getTodayTimeSummary(),
        initialData,
        refetchOnWindowFocus: false,
        staleTime: 60000,
    })

    const summary = data ?? initialData

    useEffect(() => {
        if (summary.activeTimers.length === 0) {
            return
        }

        const interval = setInterval(() => {
            setNow(Date.now())
        }, 1000)

        return () => clearInterval(interval)
    }, [summary.activeTimers.length])

    const totals: Record<(typeof SUMMARY_TYPES)[number], number> = {
        WORK: 0,
        BREAK: 0,
        PRIVATE: 0,
        OVERTIME_USE: 0,
    }

    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)

    for (const type of SUMMARY_TYPES) {
        const matchesType = (value: string) =>
            type === "WORK" ? value === "WORK" || value === "WORK_FROM_HOME" : value === type

        const intervals = summary.intervals
            .filter((interval) => matchesType(interval.type))
            .map((interval) => ({ start: interval.startTime, end: interval.endTime }))

        for (const timer of summary.activeTimers) {
            if (matchesType(timer.type)) {
                const timerStart = new Date(timer.startTime)

                intervals.push({
                    start: timerStart < dayStart ? dayStart : timerStart,
                    end: new Date(now),
                })
            }
        }

        totals[type] = unionSeconds(intervals) / 3600
    }

    return {
        totals,
        isLoading,
        error,
    }
}
