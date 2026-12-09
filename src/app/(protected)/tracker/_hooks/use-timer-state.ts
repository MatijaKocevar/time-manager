"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { getActiveTimers } from "@/app/(protected)/shared/_actions/timer-actions"
import { sharedKeys } from "@/app/(protected)/shared/_constants/query-keys"
import type { TimerDisplay } from "@/app/(protected)/shared/_schemas/timer-schemas"

interface UseTimerStateProps {
    initialActiveTimers: TimerDisplay[]
    initialWorkStart?: Date | null
    initialWorkEnd?: Date | null
}

export function useTimerState({
    initialActiveTimers,
    initialWorkStart = null,
    initialWorkEnd = null,
}: UseTimerStateProps) {
    const [now, setNow] = useState(() => Date.now())

    const { data: activeTimers } = useQuery({
        queryKey: sharedKeys.activeTimer(),
        queryFn: getActiveTimers,
        initialData: initialActiveTimers,
        refetchOnWindowFocus: false,
    })

    const timers = activeTimers ?? initialActiveTimers
    const isTimerRunning = timers.length > 0

    const runningStartMs =
        timers.length > 0
            ? Math.min(...timers.map((timer) => new Date(timer.startTime).getTime()))
            : null
    const workStartMs = initialWorkStart ? new Date(initialWorkStart).getTime() : null
    const workEndMs = initialWorkEnd ? new Date(initialWorkEnd).getTime() : null
    const dayStartMs = workStartMs ?? runningStartMs

    const finishedSeconds =
        workStartMs !== null && workEndMs !== null
            ? Math.max(0, Math.floor((workEndMs - workStartMs) / 1000))
            : null

    useEffect(() => {
        if (dayStartMs === null || finishedSeconds !== null) {
            return
        }

        const interval = setInterval(() => {
            setNow(Date.now())
        }, 1000)

        return () => clearInterval(interval)
    }, [dayStartMs, finishedSeconds])

    const elapsedSeconds =
        finishedSeconds ?? (dayStartMs !== null ? Math.floor((now - dayStartMs) / 1000) : 0)

    return {
        activeTimers: timers,
        elapsedSeconds,
        isTimerRunning,
        hasDayStarted: dayStartMs !== null,
        now,
    }
}
