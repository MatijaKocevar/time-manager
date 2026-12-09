"use client"

import { format } from "date-fns"
import { useLocale, useTranslations } from "next-intl"
import { BadgeDollarSign, Loader2 } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { DateTimePicker } from "@/components/ui/datetime-picker"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { formatHoursMinutes } from "../_utils/time-helpers"
import { useBillingRange } from "../_hooks/use-billing-range"

interface BillingRangeDialogProps {
    open: boolean
    initialDate: string
    taskId?: string
    taskTitle?: string
    onApplied?: () => void
    onOpenChange: (open: boolean) => void
}

export function BillingRangeDialog({
    open,
    initialDate,
    taskId,
    taskTitle,
    onApplied,
    onOpenChange,
}: BillingRangeDialogProps) {
    const t = useTranslations("hours.billing")
    const locale = useLocale()
    const {
        date,
        from,
        to,
        isBillable,
        preview,
        isLoading,
        error,
        setDate,
        setFrom,
        setTo,
        setIsBillable,
        loadPreview,
        apply,
    } = useBillingRange({ initialDate, taskId, onApplied })

    const timeFormat = new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
    })

    const fromDate = new Date(`${date}T${from}:00`)
    const toDate = new Date(`${date}T${to}:00`)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <BadgeDollarSign className="h-4 w-4" />
                        {t("title")}
                    </DialogTitle>
                    <DialogDescription>
                        {taskTitle ? t("descriptionTask", { task: taskTitle }) : t("description")}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                            <Label>{t("from")}</Label>
                            <DateTimePicker
                                value={fromDate}
                                onChange={(value) => {
                                    if (!value) return

                                    setDate(format(value, "yyyy-MM-dd"))
                                    setFrom(format(value, "HH:mm"))
                                }}
                                modal={true}
                                hideTime={false}
                                timePicker={{ hour: true, minute: true, second: false }}
                                timezone="Europe/Ljubljana"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label>{t("to")}</Label>
                            <DateTimePicker
                                value={toDate}
                                onChange={(value) => {
                                    if (!value) return

                                    setDate(format(value, "yyyy-MM-dd"))
                                    setTo(format(value, "HH:mm"))
                                }}
                                modal={true}
                                hideTime={false}
                                timePicker={{ hour: true, minute: true, second: false }}
                                timezone="Europe/Ljubljana"
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <Label>{t("target")}</Label>
                        <div className="grid grid-cols-2 gap-2">
                            <Button
                                type="button"
                                variant={isBillable ? "default" : "outline"}
                                onClick={() => setIsBillable(true)}
                                disabled={isLoading}
                            >
                                {t("billable")}
                            </Button>
                            <Button
                                type="button"
                                variant={!isBillable ? "default" : "outline"}
                                onClick={() => setIsBillable(false)}
                                disabled={isLoading}
                            >
                                {t("nonBillable")}
                            </Button>
                        </div>
                    </div>

                    {preview && (
                        <div className="space-y-3 rounded-md border p-3">
                            <div className="flex items-center justify-between text-sm">
                                <span className="font-medium">{t("preview")}</span>
                                <span className="text-muted-foreground">
                                    {formatHoursMinutes(preview.totals.seconds / 3600)}{" "}
                                    {t("willChange")}
                                </span>
                            </div>

                            {preview.segments.length === 0 && (
                                <p className="text-sm text-muted-foreground">{t("nothing")}</p>
                            )}

                            <div className="max-h-56 space-y-2 overflow-auto">
                                {preview.segments.map((segment) => (
                                    <div
                                        key={`${segment.id}-${segment.startTime.toISOString()}`}
                                        className="flex items-center justify-between gap-2 text-sm"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate">{segment.taskTitle}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {timeFormat.format(segment.startTime)} –{" "}
                                                {timeFormat.format(segment.endTime)}
                                                {" · "}
                                                {formatHoursMinutes(segment.insideSeconds / 3600)}
                                            </p>
                                        </div>
                                        <Badge
                                            variant={
                                                segment.action === "split" ? "secondary" : "outline"
                                            }
                                        >
                                            {segment.action === "split"
                                                ? t("willSplit")
                                                : isBillable
                                                  ? t("billable")
                                                  : t("nonBillable")}
                                        </Badge>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {error && <p className="text-sm text-destructive">{error}</p>}

                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => onOpenChange(false)}>
                            {t("cancel")}
                        </Button>
                        <Button variant="secondary" onClick={loadPreview} disabled={isLoading}>
                            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {t("preview")}
                        </Button>
                        <Button onClick={apply} disabled={isLoading || !preview}>
                            {t("apply")}
                        </Button>
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>
    )
}
