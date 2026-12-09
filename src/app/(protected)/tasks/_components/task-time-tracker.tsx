"use client"

import { useEffect, useState } from "react"
import { Play, Square } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { ArrivalDialog } from "@/components/arrival-dialog"
import { useQueryClient } from "@tanstack/react-query"
import { startTimer, stopTimer } from "@/app/(protected)/shared/_actions/timer-actions"
import { useTasksStore } from "../_stores/tasks-store"
import { useTaskDialogStore } from "../_stores/task-dialog-stores"
import { taskKeys } from "../_constants/query-keys"
import { formatDuration } from "../_utils/time-helpers"
import { sharedKeys } from "@/app/(protected)/shared/_constants/query-keys"
import type { TaskTreeNode } from "../_schemas"

interface TaskTimeTrackerProps {
    task: TaskTreeNode
}

export function TaskTimeTracker({ task }: TaskTimeTrackerProps) {
    const [showArrivalDialog, setShowArrivalDialog] = useState(false)
    const [hasApprovedWFH, setHasApprovedWFH] = useState<boolean>(false)
    const [wfhLocation, setWfhLocation] = useState<string | null>(null)
    const [now, setNow] = useState(() => Date.now())
    const queryClient = useQueryClient()
    const t = useTranslations("tasks.actions")
    const tClock = useTranslations("clock")
    const tCommon = useTranslations("common")
    const runningTimer = useTasksStore((state) =>
        state.activeTimers.find((timer) => timer.taskId === task.id)
    )
    const setActiveTimer = useTasksStore((state) => state.setActiveTimer)
    const removeActiveTimer = useTasksStore((state) => state.removeActiveTimer)
    const openTimeEntriesDialog = useTaskDialogStore((state) => state.openTimeEntriesDialog)
    const setTaskOperationLoading = useTasksStore((state) => state.setTaskOperationLoading)
    const isLoading = useTasksStore(
        (state) => state.taskOperations.get(task.id)?.isLoading ?? false
    )

    const isRunning = Boolean(runningTimer)
    const elapsedSeconds = runningTimer
        ? Math.floor((now - runningTimer.startTime.getTime()) / 1000)
        : null

    useEffect(() => {
        if (!runningTimer) {
            return
        }

        const interval = setInterval(() => {
            setNow(Date.now())
        }, 1000)

        return () => clearInterval(interval)
    }, [runningTimer])

    const handleStart = async () => {
        setTaskOperationLoading(task.id, true)
        try {
            const result = await startTimer({ taskId: task.id })

            if (result.success && result.entryId) {
                setActiveTimer(task.id, result.entryId, new Date())
                await queryClient.invalidateQueries({ queryKey: sharedKeys.activeTimer() })
                await queryClient.invalidateQueries({ queryKey: taskKeys.all })

                if (result.shouldShowArrivalDialog) {
                    setHasApprovedWFH(result.hasApprovedWFH ?? false)
                    setWfhLocation(result.wfhLocation ?? null)
                    setShowArrivalDialog(true)
                }
            } else {
                console.error("Failed to start timer:", result.error)
            }
        } catch (error) {
            console.error("Failed to start timer:", error)
        } finally {
            setTaskOperationLoading(task.id, false)
        }
    }

    const handleStop = async () => {
        if (!runningTimer) return

        setTaskOperationLoading(task.id, true)
        try {
            const result = await stopTimer({ id: runningTimer.entryId })

            if (result.success) {
                removeActiveTimer(runningTimer.entryId)
                await queryClient.invalidateQueries({ queryKey: taskKeys.all })
                await queryClient.invalidateQueries({ queryKey: sharedKeys.activeTimer() })
            } else {
                console.error("Failed to stop timer:", result.error)
            }
        } catch (error) {
            console.error("Failed to stop timer:", error)
        } finally {
            setTaskOperationLoading(task.id, false)
        }
    }

    const handleClick = () => {
        openTimeEntriesDialog(task.id)
    }

    const arrivalDialogTranslations = {
        title: tClock("arrivalDialog.title"),
        message: tClock("arrivalDialog.message"),
        yesButton: tClock("arrivalDialog.yesButton"),
        noButton: tClock("arrivalDialog.noButton"),
        successMessage: tClock("arrivalDialog.successMessage"),
        errorTitle: tCommon("error.title"),
        workFromHomeCheckbox: tClock("arrivalDialog.workFromHomeCheckbox"),
        workFromHomeApproved: tClock("arrivalDialog.workFromHomeApproved"),
    }

    return (
        <>
            <div className="flex items-center gap-2">
                <Button
                    variant={isRunning ? "destructive" : "default"}
                    size="sm"
                    onClick={isRunning ? handleStop : handleStart}
                    disabled={isLoading}
                    className="tasks-time-tracker h-8 w-8 p-0"
                    aria-label={isRunning ? t("stopTimer") : t("startTimer")}
                >
                    {isRunning ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <button
                    onClick={handleClick}
                    className="tasks-time-entries-btn text-sm font-mono hover:underline cursor-pointer"
                >
                    {isRunning
                        ? formatDuration(elapsedSeconds ?? 0)
                        : formatDuration(task.totalTime ?? 0)}
                </button>
            </div>
            <ArrivalDialog
                open={showArrivalDialog}
                onOpenChange={setShowArrivalDialog}
                translations={arrivalDialogTranslations}
                hasApprovedWFH={hasApprovedWFH}
                wfhLocation={wfhLocation}
            />
        </>
    )
}
