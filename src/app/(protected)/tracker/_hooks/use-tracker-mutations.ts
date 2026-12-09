import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
    startTimer,
    stopAllTimers,
    stopTimer,
} from "@/app/(protected)/shared/_actions/timer-actions"
import { useTrackerStore } from "../_stores/tracker-store"
import { useTasksStore } from "@/app/(protected)/tasks/_stores/tasks-store"
import { taskKeys } from "@/app/(protected)/tasks/_constants/query-keys"
import { sharedKeys } from "@/app/(protected)/shared/_constants/query-keys"
import { trackerKeys } from "../_constants/query-keys"

export function useTrackerMutations(
    onArrivalNeeded?: (hasApprovedWFH: boolean, wfhLocation: string | null) => void
) {
    const queryClient = useQueryClient()
    const setError = useTrackerStore((state) => state.setError)
    const removeActiveTimer = useTasksStore((state) => state.removeActiveTimer)
    const clearActiveTimers = useTasksStore((state) => state.clearActiveTimers)

    const invalidateTimerData = () => {
        queryClient.invalidateQueries({ queryKey: sharedKeys.activeTimer() })
        queryClient.invalidateQueries({ queryKey: trackerKeys.dailySummary() })
        queryClient.invalidateQueries({ queryKey: trackerKeys.taskEntryCounts() })
        queryClient.invalidateQueries({ queryKey: taskKeys.activeTimer() })
    }

    const startMutation = useMutation({
        mutationFn: startTimer,
        onMutate: () => {
            setError("")
        },
        onSuccess: (data) => {
            if (data.error) {
                setError(data.error)
            } else if (data.success) {
                if (data.shouldShowArrivalDialog && onArrivalNeeded) {
                    onArrivalNeeded(data.hasApprovedWFH ?? false, data.wfhLocation ?? null)
                }
                invalidateTimerData()
            }
        },
        onError: (error) => {
            setError(error.message)
        },
    })

    const stopMutation = useMutation({
        mutationFn: stopTimer,
        onMutate: () => {
            setError("")
        },
        onSuccess: (data, variables) => {
            if (data.error) {
                setError(data.error)
            } else {
                removeActiveTimer(variables.id)
                invalidateTimerData()
            }
        },
        onError: (error) => {
            setError(error.message)
        },
    })

    const stopAllMutation = useMutation({
        mutationFn: stopAllTimers,
        onMutate: () => {
            setError("")
        },
        onSuccess: (data) => {
            if ("error" in data && data.error) {
                setError(data.error)
            } else {
                clearActiveTimers()
                invalidateTimerData()
            }
        },
        onError: (error) => {
            setError(error.message)
        },
    })

    return {
        startMutation,
        stopMutation,
        stopAllMutation,
        isLoading: startMutation.isPending || stopMutation.isPending || stopAllMutation.isPending,
    }
}
