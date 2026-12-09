import type { HourType, Prisma, RequestType } from "@/../../prisma/generated/client"

export interface TimeInterval {
    start: Date
    end: Date
}

export function unionSeconds(intervals: TimeInterval[]): number {
    if (intervals.length === 0) {
        return 0
    }

    const ranges = intervals
        .map((interval) => [new Date(interval.start).getTime(), new Date(interval.end).getTime()])
        .filter(([start, end]) => end > start)
        .sort((a, b) => a[0] - b[0])

    if (ranges.length === 0) {
        return 0
    }

    let totalMs = 0
    let [currentStart, currentEnd] = ranges[0]

    for (let index = 1; index < ranges.length; index += 1) {
        const [start, end] = ranges[index]

        if (start <= currentEnd) {
            currentEnd = Math.max(currentEnd, end)
        } else {
            totalMs += currentEnd - currentStart
            currentStart = start
            currentEnd = end
        }
    }

    totalMs += currentEnd - currentStart

    return Math.floor(totalMs / 1000)
}

type RequestReader = Pick<Prisma.TransactionClient, "request">

export async function resolveActiveRequestHourType(
    db: RequestReader,
    userId: string,
    at: Date = new Date(),
    exclude: RequestType[] = []
): Promise<HourType | null> {
    const requests = await db.request.findMany({
        where: {
            userId,
            status: "APPROVED",
            affectsHourType: true,
            cancelledAt: null,
            ...(exclude.length > 0 ? { type: { notIn: exclude } } : {}),
        },
        orderBy: {
            approvedAt: "desc",
        },
    })

    for (const request of requests) {
        let requestStart: Date
        let requestEnd: Date

        if (request.isFullDay || !request.startTime || !request.endTime) {
            requestStart = new Date(request.startDate)
            requestStart.setUTCHours(0, 0, 0, 0)
            requestEnd = new Date(request.endDate)
            requestEnd.setUTCHours(23, 59, 59, 999)
        } else {
            const [startHour, startMin] = request.startTime.split(":").map(Number)
            const [endHour, endMin] = request.endTime.split(":").map(Number)

            requestStart = new Date(request.startDate)
            requestStart.setUTCHours(startHour, startMin, 0, 0)
            requestEnd = new Date(request.endDate)
            requestEnd.setUTCHours(endHour, endMin, 0, 0)
        }

        if (at >= requestStart && at <= requestEnd) {
            return request.type
        }
    }

    return null
}
