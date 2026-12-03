"use client"

import { useEffect, useState } from "react"
import { format } from "date-fns"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useTranslations } from "next-intl"
import { useCreateRequestStore } from "../_stores/create-request-store"
import { createUrnikNetTimeChangeRequest } from "../_actions/create-urnik-net-time-change-request-action"
import { fetchUrnikDayTimeInfo } from "../_actions/fetch-urnik-day-time-action"
import type { UrnikTimeChangeMode } from "../_schemas/create-urnik-net-time-change-request-schema"

interface CreateTimeChangeRequestFormProps {
    mode: UrnikTimeChangeMode
}

export function CreateTimeChangeRequestForm({ mode }: CreateTimeChangeRequestFormProps) {
    const t = useTranslations("urnikNetOverview.createRequest")
    const isSubmitting = useCreateRequestStore((state) => state.isSubmitting)
    const error = useCreateRequestStore((state) => state.error)
    const setSubmitting = useCreateRequestStore((state) => state.setSubmitting)
    const setError = useCreateRequestStore((state) => state.setError)
    const closeDialog = useCreateRequestStore((state) => state.closeDialog)

    const [dateValue, setDateValue] = useState(() => format(new Date(), "yyyy-MM-dd"))
    const [time, setTime] = useState("")
    const [comment, setComment] = useState("")
    const [currentTime, setCurrentTime] = useState<string | null>(null)
    const [estimatedTime, setEstimatedTime] = useState<string | null>(null)
    const [infoLoading, setInfoLoading] = useState(true)
    const [infoError, setInfoError] = useState<string | null>(null)

    useEffect(() => {
        let cancelled = false

        async function loadDayInfo() {
            if (!dateValue) {
                setCurrentTime(null)
                setEstimatedTime(null)
                setInfoLoading(false)
                setInfoError(null)
                return
            }

            setInfoLoading(true)
            setInfoError(null)

            const result = await fetchUrnikDayTimeInfo(mode, new Date(`${dateValue}T00:00:00`))

            if (cancelled) return

            if (result.success && result.data) {
                setCurrentTime(result.data.currentTime)
                setEstimatedTime(result.data.estimatedTime)
            } else {
                setCurrentTime(null)
                setEstimatedTime(null)
                setInfoError(result.error || null)
            }

            setInfoLoading(false)
        }

        loadDayInfo()

        return () => {
            cancelled = true
        }
    }, [mode, dateValue])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!dateValue || !time) return

        setSubmitting(true)
        setError(null)

        const result = await createUrnikNetTimeChangeRequest({
            mode,
            date: new Date(`${dateValue}T00:00:00`),
            time,
            comment: comment || undefined,
        })

        if (result.success) {
            toast.success(t("successMessage"))
            if (result.warning) {
                toast.warning(result.warning)
            }
            setTimeout(() => {
                closeDialog()
            }, 1500)
        } else {
            setError(result.error || "Unknown error")
            toast.error(`${t("errorPrefix")} ${result.error}`)
        }

        setSubmitting(false)
    }

    const handleRetry = () => {
        handleSubmit(new Event("submit") as unknown as React.FormEvent)
    }

    const timeValue = (value: string | null, fallback: string) => {
        if (infoLoading) return "..."
        return value || fallback
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
            <div className="flex items-center gap-2 pb-2 border-b">
                <span className="text-sm text-muted-foreground">{t("timeChangeLabel")}:</span>
                <span className="text-sm font-medium">
                    {mode === "START" ? t("typeStartTime") : t("typeEndTime")}
                </span>
            </div>

            {error && (
                <div className="text-sm text-red-600 bg-red-50 dark:bg-red-950/20 p-3 rounded-md flex items-center justify-between">
                    <span>{error}</span>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleRetry}
                        disabled={isSubmitting}
                        className="ml-2 shrink-0"
                    >
                        {t("retryButton")}
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                    <Label htmlFor="time-change-date">{t("dateLabel")}</Label>
                    <Input
                        id="time-change-date"
                        type="date"
                        value={dateValue}
                        onChange={(e) => setDateValue(e.target.value)}
                        disabled={isSubmitting}
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="time-change-time">{t("newTimeLabel")}</Label>
                    <Input
                        id="time-change-time"
                        type="time"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        disabled={isSubmitting}
                    />
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                    <Label>{t("estimatedTimeLabel")}</Label>
                    <Input
                        readOnly
                        value={timeValue(estimatedTime, t("timeChangeNotSet"))}
                        className="text-right"
                    />
                </div>
                <div className="space-y-2">
                    <Label>{t("currentTimeLabel")}</Label>
                    <Input
                        readOnly
                        value={timeValue(currentTime, t("timeChangeNotRecorded"))}
                        className="text-right"
                    />
                </div>
            </div>

            {infoError && <p className="text-xs text-muted-foreground">{infoError}</p>}

            <div className="space-y-2">
                <Label htmlFor="time-change-comment">{t("commentLabel")}</Label>
                <Textarea
                    id="time-change-comment"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    rows={2}
                    disabled={isSubmitting}
                />
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting || !dateValue || !time}>
                {isSubmitting ? "..." : t("submitButton")}
            </Button>
        </form>
    )
}
