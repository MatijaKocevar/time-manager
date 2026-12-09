"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { hourKeys } from "../_constants/query-keys"
import { taskKeys } from "@/app/(protected)/tasks/_constants/query-keys"
import { timeSheetKeys } from "@/app/(protected)/time-sheets/_constants/query-keys"
import { applyBillingRange, getBillingPreview } from "../_actions/billing-actions"
import type { BillingPreview } from "../_schemas/billing-schemas"

interface UseBillingRangeOptions {
    initialDate: string
    taskId?: string
    onApplied?: () => void
}

export function useBillingRange({ initialDate, taskId, onApplied }: UseBillingRangeOptions) {
    const queryClient = useQueryClient()
    const t = useTranslations("hours.billing")

    const [date, setDate] = useState(initialDate)
    const [from, setFrom] = useState("00:00")
    const [to, setTo] = useState("23:59")
    const [isBillable, setIsBillable] = useState(true)
    const [preview, setPreview] = useState<BillingPreview | null>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    function clearPreview() {
        setPreview(null)
        setError(null)
    }

    async function loadPreview() {
        setIsLoading(true)
        setError(null)

        try {
            const result = await getBillingPreview({ date, from, to, taskId, isBillable })

            if ("error" in result) {
                setError(result.error)
                setPreview(null)
                return
            }

            setPreview(result.data)
        } finally {
            setIsLoading(false)
        }
    }

    async function apply() {
        setIsLoading(true)
        setError(null)

        try {
            const result = await applyBillingRange({ date, from, to, taskId, isBillable })

            if ("error" in result) {
                setError(result.error)
                return
            }

            setPreview(null)
            toast.success(
                t("applied", {
                    updated: result.data.updated,
                    created: result.data.created,
                })
            )
            await queryClient.invalidateQueries({ queryKey: hourKeys.all })
            await queryClient.invalidateQueries({ queryKey: taskKeys.all })
            await queryClient.invalidateQueries({ queryKey: timeSheetKeys.all })
            onApplied?.()
        } finally {
            setIsLoading(false)
        }
    }

    return {
        date,
        from,
        to,
        isBillable,
        preview,
        isLoading,
        error,
        setDate: (value: string) => {
            setDate(value)
            clearPreview()
        },
        setFrom: (value: string) => {
            setFrom(value)
            clearPreview()
        },
        setTo: (value: string) => {
            setTo(value)
            clearPreview()
        },
        setIsBillable: (value: boolean) => {
            setIsBillable(value)
            clearPreview()
        },
        clearPreview,
        loadPreview,
        apply,
    }
}
