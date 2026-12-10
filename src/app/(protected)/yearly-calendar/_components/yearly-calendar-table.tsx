"use client"

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import type { HourType } from "@/../../prisma/generated/client"
import { type DayData } from "../_actions/yearly-calendar-actions"
import { isValidDate, createDateKey, parseLocalDate } from "../_utils/date-helpers"
import { HOUR_TYPE_ABBREVIATIONS } from "../_utils/hour-type-abbreviations"
import { getWorkTypeColor, getWorkTypeDotColor, type WorkType } from "@/lib/work-type-styles"
import { useTimeSheetsStore } from "@/app/(protected)/time-sheets/_stores/time-sheets-store"
import { useMemo } from "react"
import { useHolidays } from "@/app/(protected)/time-sheets/_hooks/use-holidays"

interface YearlyCalendarTableProps {
    year: number
    data: Record<string, DayData>
    initialHolidays: Array<{ date: Date; name: string }>
    translations: {
        months: string[]
        weekdays: string[]
    }
}

function buildHolidayMap(holidays: Array<{ date: Date; name: string }>) {
    const map = new Map<string, { date: Date; name: string }>()
    holidays.forEach((holiday) => {
        const key = `${holiday.date.getFullYear()}-${String(holiday.date.getMonth() + 1).padStart(2, "0")}-${String(holiday.date.getDate()).padStart(2, "0")}`
        map.set(key, holiday)
    })
    return map
}

export function YearlyCalendarTable({
    year,
    data,
    initialHolidays,
    translations,
}: YearlyCalendarTableProps) {
    const openDayEntriesDialog = useTimeSheetsStore((state) => state.openDayEntriesDialog)
    const startOfYear = new Date(year, 0, 1).toISOString()
    const endOfYear = new Date(year, 11, 31, 23, 59, 59).toISOString()
    const holidays = useHolidays(startOfYear, endOfYear, initialHolidays)

    const holidaysByDate = useMemo(() => buildHolidayMap(holidays), [holidays])

    const handleCellClick = (dateKey: string, hasData: boolean) => {
        if (hasData) {
            const date = parseLocalDate(dateKey)
            openDayEntriesDialog(date.toISOString())
        }
    }

    const days = Array.from({ length: 31 }, (_, i) => i + 1)

    return (
        <div id="yearly-table" className="border rounded-lg overflow-hidden h-full">
            <div className="hidden xl:block h-full">
                <Table className="h-full table-fixed">
                    <colgroup>
                        <col style={{ width: "110px" }} />
                    </colgroup>
                    <TableHeader className="sticky top-0 z-30 bg-background">
                        <TableRow>
                            <TableHead className="sticky left-0 z-40 bg-background border-r font-semibold text-center"></TableHead>
                            {days.map((day) => (
                                <TableHead key={day} className="text-center text-xs p-1">
                                    {day}
                                </TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {Array.from({ length: 12 }, (_, monthIndex) => {
                            const month = monthIndex + 1

                            return (
                                <TableRow key={month}>
                                    <TableCell className="sticky left-0 z-20 bg-background border-r font-semibold text-center align-middle">
                                        {translations.months[monthIndex]}
                                    </TableCell>
                                    {days.map((day) => {
                                        const isValid = isValidDate(year, month, day)

                                        if (!isValid) {
                                            return (
                                                <TableCell
                                                    key={day}
                                                    className="p-0.5 text-center opacity-30 pointer-events-none bg-muted/30 align-middle overflow-hidden"
                                                />
                                            )
                                        }

                                        const dateKey = createDateKey(year, month, day)
                                        const dayData = data[dateKey]
                                        const hasData = !!dayData && dayData.totalHours > 0

                                        const date = new Date(year, month - 1, day)
                                        const isWeekendDay =
                                            date.getDay() === 0 || date.getDay() === 6
                                        const holiday = holidaysByDate.get(dateKey)

                                        let bgClass = ""
                                        if (holiday) {
                                            bgClass = "bg-orange-100 dark:bg-orange-950"
                                        } else if (isWeekendDay) {
                                            bgClass = "bg-muted/50"
                                        }

                                        return (
                                            <TableCell
                                                key={day}
                                                className={`relative p-0.5 text-center align-middle overflow-hidden ${bgClass} ${hasData ? "yearly-cell cursor-pointer hover:ring-2 hover:ring-primary" : ""}`}
                                                onClick={() => handleCellClick(dateKey, hasData)}
                                            >
                                                {hasData && (
                                                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
                                                        <div className="flex flex-wrap gap-1 justify-center">
                                                            {Object.entries(dayData.types).map(
                                                                ([type, hours]) => {
                                                                    const hourType =
                                                                        type as HourType

                                                                    return (
                                                                        <span
                                                                            key={type}
                                                                            className={`inline-block size-2 rounded-full ${getWorkTypeDotColor(hourType as WorkType)}`}
                                                                            title={`${hourType}: ${Number(hours).toFixed(1)}h`}
                                                                        />
                                                                    )
                                                                }
                                                            )}
                                                        </div>
                                                        <div className="text-[10px] font-semibold text-foreground mt-0.5">
                                                            {(() => {
                                                                const hours = Math.floor(
                                                                    dayData.totalHours
                                                                )
                                                                const minutes = Math.round(
                                                                    (dayData.totalHours - hours) *
                                                                        60
                                                                )
                                                                return minutes > 0
                                                                    ? `${hours}h ${minutes}m`
                                                                    : `${hours}h`
                                                            })()}
                                                        </div>
                                                    </div>
                                                )}
                                            </TableCell>
                                        )
                                    })}
                                </TableRow>
                            )
                        })}
                    </TableBody>
                </Table>
            </div>
            <div className="xl:hidden h-full overflow-y-auto p-3 space-y-5">
                {Array.from({ length: 12 }, (_, monthIndex) => {
                    const month = monthIndex + 1
                    const daysInMonth = new Date(year, month, 0).getDate()
                    const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7

                    return (
                        <div key={month}>
                            <div className="text-sm font-semibold mb-2">
                                {translations.months[monthIndex]}
                            </div>
                            <div className="grid grid-cols-7 gap-1 text-center">
                                {translations.weekdays.map((weekday) => (
                                    <div
                                        key={weekday}
                                        className="text-[10px] font-medium text-muted-foreground"
                                    >
                                        {weekday}
                                    </div>
                                ))}
                                {Array.from({ length: firstWeekday }, (_, i) => (
                                    <div key={`empty-${i}`} />
                                ))}
                                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                                    const dateKey = createDateKey(year, month, day)
                                    const dayData = data[dateKey]
                                    const totalHours = dayData?.totalHours ?? 0
                                    const hasData = totalHours > 0
                                    const hourTypes = Object.entries(dayData?.types ?? {})

                                    const date = new Date(year, month - 1, day)
                                    const isWeekendDay = date.getDay() === 0 || date.getDay() === 6
                                    const holiday = holidaysByDate.get(dateKey)

                                    let bgClass = "bg-muted/30"
                                    if (holiday) {
                                        bgClass = "bg-orange-100 dark:bg-orange-950"
                                    } else if (isWeekendDay) {
                                        bgClass = "bg-muted/50"
                                    } else if (hasData) {
                                        bgClass = "bg-primary/10"
                                    }

                                    const hours = Math.floor(totalHours)
                                    const minutes = Math.round((totalHours - hours) * 60)

                                    return (
                                        <button
                                            key={day}
                                            type="button"
                                            disabled={!hasData}
                                            onClick={() => handleCellClick(dateKey, hasData)}
                                            className={`rounded-md py-1 min-h-[44px] flex flex-col items-center justify-center ${bgClass} ${hasData ? "yearly-cell cursor-pointer hover:ring-2 hover:ring-primary" : ""}`}
                                        >
                                            <span className="text-xs font-medium">{day}</span>
                                            {hasData ? (
                                                <span className="flex flex-wrap gap-0.5 justify-center px-0.5">
                                                    {hourTypes.map(([type, typeHours]) => {
                                                        const hourType = type as HourType

                                                        return (
                                                            <span
                                                                key={type}
                                                                className={`inline-block px-0.5 py-0 rounded text-[8px] font-medium ${getWorkTypeColor(hourType as WorkType, "default")}`}
                                                                title={`${hourType}: ${Number(typeHours).toFixed(1)}h`}
                                                            >
                                                                {HOUR_TYPE_ABBREVIATIONS[hourType]}
                                                            </span>
                                                        )
                                                    })}
                                                </span>
                                            ) : null}
                                            {hasData ? (
                                                <span className="text-[9px] font-semibold text-muted-foreground">
                                                    {minutes > 0
                                                        ? `${hours}h ${minutes}m`
                                                        : `${hours}h`}
                                                </span>
                                            ) : null}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
