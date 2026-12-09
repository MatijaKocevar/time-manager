import { useEffect, useRef } from "react"
import type { HourType } from "@/../../prisma/generated/client"
import { useTrackerStore } from "../_stores/tracker-store"
import { saveTrackerPreferences, getSystemTaskByType } from "../_actions/tracker-actions"

interface UseTrackerSelectionProps {
    initialSelectedType: HourType
    initialSelectedTaskId: string | null
    activeTimerData?: {
        type: HourType
        taskId: string
    } | null
}

export function useTrackerSelection({
    initialSelectedType,
    initialSelectedTaskId,
    activeTimerData,
}: UseTrackerSelectionProps) {
    const selectedType = useTrackerStore((state) => state.selectedType)
    const selectedTaskId = useTrackerStore((state) => state.selectedTaskId)
    const setSelectedTypeStore = useTrackerStore((state) => state.setSelectedType)
    const setSelectedTaskIdStore = useTrackerStore((state) => state.setSelectedTaskId)

    const isFirstMount = useRef(true)

    const isWorkType = (t: HourType) => t === "WORK" || t === "WORK_FROM_HOME"

    const lastWorkTaskRef = useRef<string | null>(
        isWorkType(initialSelectedType) ? initialSelectedTaskId : null
    )

    useEffect(() => {
        if (activeTimerData) {
            setSelectedTypeStore(activeTimerData.type)
            setSelectedTaskIdStore(activeTimerData.taskId)
        } else if (isFirstMount.current) {
            setSelectedTypeStore(initialSelectedType)
            setSelectedTaskIdStore(initialSelectedTaskId)
        }

        isFirstMount.current = false
    }, [
        activeTimerData,
        initialSelectedType,
        initialSelectedTaskId,
        setSelectedTypeStore,
        setSelectedTaskIdStore,
    ])

    const handleTypeChange = async (type: string) => {
        const newType = type as HourType
        setSelectedTypeStore(newType)

        // For BREAK, PRIVATE and OVERTIME_USE, fetch the system task ID
        if (newType === "BREAK" || newType === "PRIVATE" || newType === "OVERTIME_USE") {
            lastWorkTaskRef.current = selectedTaskId

            const systemTask = await getSystemTaskByType(newType)
            const taskId = systemTask?.id ?? null
            setSelectedTaskIdStore(taskId)
            saveTrackerPreferences(newType, taskId)
        } else {
            const restoredTaskId = lastWorkTaskRef.current
            setSelectedTaskIdStore(restoredTaskId)
            saveTrackerPreferences(newType, restoredTaskId)
        }
    }

    const handleTaskChange = (taskId: string) => {
        lastWorkTaskRef.current = taskId
        setSelectedTaskIdStore(taskId)
        saveTrackerPreferences(selectedType, taskId)
    }

    return {
        selectedType,
        selectedTaskId,
        handleTypeChange,
        handleTaskChange,
    }
}
