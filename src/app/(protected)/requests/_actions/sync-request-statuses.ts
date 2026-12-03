"use server"

import { prisma } from "@/lib/prisma"
import { URNIK_USER_AGENT } from "@/app/(protected)/urnik-net-overview/_utils/constants"
import { loginToUrnikNet } from "@/app/(protected)/urnik-net-overview/requests/_actions/urnik-net-auth"
import {
    buildUrnikNetRequestsYearUrl,
    extractTrackingStatuses,
    parseUrnikNetRequestsHtml,
} from "@/app/(protected)/urnik-net-overview/requests/_utils/parse-requests"
import { systemApproveRequest, systemRejectRequest } from "./request-actions"
import { requireAdmin } from "@/lib/auth-helpers"

export async function syncRequestStatuses(): Promise<{
    success: boolean
    synced?: number
    errors?: string[]
}> {
    try {
        await requireAdmin()

        const pendingUrnikRequests = await prisma.request.findMany({
            where: {
                urnikNetSynced: true,
                status: "PENDING",
                urnikNetStatus: "PENDING",
            },
            select: {
                id: true,
                userId: true,
            },
        })

        if (pendingUrnikRequests.length === 0) {
            return { success: true, synced: 0 }
        }

        const byUser = new Map<string, string[]>()
        for (const req of pendingUrnikRequests) {
            const list = byUser.get(req.userId) ?? []
            list.push(req.id)
            byUser.set(req.userId, list)
        }

        let synced = 0
        const errors: string[] = []

        for (const [userId, requestIds] of byUser) {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { urnikUsername: true, urnikPassword: true },
            })

            if (!user?.urnikUsername || !user?.urnikPassword) {
                continue
            }

            const loginResult = await loginToUrnikNet(user.urnikUsername, user.urnikPassword)
            if (!loginResult.success || !loginResult.cookie) {
                continue
            }

            const currentYear = new Date().getFullYear()
            const statusRows: Array<{ trackingId: string; status: string }> = []

            for (const year of [currentYear, currentYear - 1]) {
                try {
                    const response = await fetch(buildUrnikNetRequestsYearUrl(year), {
                        method: "GET",
                        headers: {
                            "User-Agent": URNIK_USER_AGENT,
                            Cookie: loginResult.cookie,
                        },
                    })
                    if (!response.ok) {
                        continue
                    }

                    const parsed = parseUrnikNetRequestsHtml(await response.text())
                    if (!parsed.success || !parsed.data) {
                        errors.push(`User ${userId}: ${parsed.error ?? "Failed to parse requests"}`)
                        continue
                    }

                    statusRows.push(...extractTrackingStatuses(parsed.data))
                } catch (_err) {
                    continue
                }
            }

            for (const requestId of requestIds) {
                const row = statusRows.find((r) => r.trackingId === requestId)
                if (!row) continue

                const normalizedStatus = row.status.toLowerCase()

                if (normalizedStatus.includes("confirm")) {
                    const result = await systemApproveRequest(requestId)
                    if ("error" in result) {
                        errors.push(`Request ${requestId}: ${result.error}`)
                    } else {
                        synced++
                    }
                } else if (
                    normalizedStatus.includes("cancel") ||
                    normalizedStatus.includes("reject")
                ) {
                    const result = await systemRejectRequest(
                        requestId,
                        `Urnik.net status: ${row.status}`
                    )
                    if ("error" in result) {
                        errors.push(`Request ${requestId}: ${result.error}`)
                    } else {
                        synced++
                    }
                }
            }
        }

        return {
            success: true,
            synced,
            errors: errors.length > 0 ? errors : undefined,
        }
    } catch (error) {
        return {
            success: false,
            errors: [error instanceof Error ? error.message : "Unknown error"],
        }
    }
}
