"use server"

import { requireAuth } from "@/lib/auth-helpers"
import { prisma } from "@/lib/prisma"
import { URNIK_USER_AGENT } from "../../_utils/constants"
import { getErrorMessage } from "../../_utils/helpers"
import {
    buildUrnikNetRequestsUrl,
    buildUrnikNetRequestsYearUrl,
    parseUrnikNetRequestsHtml,
} from "../_utils/parse-requests"
import type { UrnikNetRequest } from "../_utils/request-row-helpers"
import { loginToUrnikNet } from "./urnik-net-auth"

export async function fetchUrnikNetRequests(month?: string) {
    const session = await requireAuth()

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
            urnikUsername: true,
            urnikPassword: true,
        },
    })

    if (!user?.urnikUsername || !user?.urnikPassword) {
        return { success: false, error: "No credentials saved" }
    }

    const loginResult = await loginToUrnikNet(user.urnikUsername, user.urnikPassword)

    if (!loginResult.success || !loginResult.cookie) {
        return { success: false, error: loginResult.error || "Login failed" }
    }

    try {
        const currentYear = new Date().getFullYear()
        const urls = month
            ? [buildUrnikNetRequestsUrl(month)]
            : [buildUrnikNetRequestsUrl(), buildUrnikNetRequestsYearUrl(currentYear - 1)]

        const requests: UrnikNetRequest[] = []

        for (const [index, url] of urls.entries()) {
            const response = await fetch(url, {
                method: "GET",
                headers: {
                    "User-Agent": URNIK_USER_AGENT,
                    Cookie: loginResult.cookie,
                    "X-Requested-With": "XMLHttpRequest",
                },
            })

            if (!response.ok) {
                if (index === 0) {
                    return { success: false, error: `Failed to fetch requests: ${response.status}` }
                }
                continue
            }

            const html = await response.text()
            const parsed = parseUrnikNetRequestsHtml(html)

            if (!parsed.structureValid) {
                return {
                    success: false,
                    error: parsed.error || "HTML structure validation failed",
                    structureChanged: true,
                }
            }

            if (!parsed.success) {
                if (index === 0) {
                    return { success: false, error: parsed.error || "Failed to parse HTML" }
                }
                continue
            }

            requests.push(...(parsed.data ?? []))
        }

        return { success: true, data: requests }
    } catch (error) {
        return {
            success: false,
            error: getErrorMessage(error, "Unknown error occurred"),
        }
    }
}
