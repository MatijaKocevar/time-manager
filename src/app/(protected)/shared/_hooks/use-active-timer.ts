"use client"

import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { getActiveTimers } from "@/app/(protected)/shared/_actions/timer-actions"
import { useTasksStore } from "@/app/(protected)/tasks/_stores/tasks-store"
import { sharedKeys } from "../_constants/query-keys"

export function useActiveTimer() {
    const activeTimers = useTasksStore((state) => state.activeTimers)
    const setActiveTimer = useTasksStore((state) => state.setActiveTimer)
    const clearActiveTimers = useTasksStore((state) => state.clearActiveTimers)

    const { data: activeTimersData } = useQuery({
        queryKey: sharedKeys.activeTimer(),
        queryFn: getActiveTimers,
        gcTime: 0,
        refetchOnMount: true,
    })

    useEffect(() => {
        if (!activeTimersData) {
            return
        }

        const localById = new Map(activeTimers.map((timer) => [timer.entryId, timer]))
        const isInSync =
            activeTimersData.length === activeTimers.length &&
            activeTimersData.every((timer) => {
                const local = localById.get(timer.id)

                return (
                    local &&
                    local.taskId === timer.taskId &&
                    local.startTime.getTime() === timer.startTime.getTime()
                )
            })

        if (isInSync) {
            return
        }

        clearActiveTimers()

        for (const timer of activeTimersData) {
            setActiveTimer(timer.taskId, timer.id, timer.startTime)
        }
    }, [activeTimersData, activeTimers, setActiveTimer, clearActiveTimers])

    return { activeTimersData: activeTimersData ?? [], activeTimers }
}
