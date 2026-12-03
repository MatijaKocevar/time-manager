import { getErrorMessage } from "../../_utils/helpers"
import type { UrnikNetRequest } from "./request-row-helpers"

type UrnikNetRequestField = Exclude<keyof UrnikNetRequest, "hasActions">

const TRACKING_ID_REGEX = /\b(c[a-z0-9]{24})\b/i

const REQUESTS_TABLE_REGEX = /<table[^>]*class="[^"]*\bto-table\b[^"]*"[^>]*>([\s\S]*?)<\/table>/i

const HEADER_FIELD_BY_LABEL: Record<string, UrnikNetRequestField> = {
    "no.": "no",
    "request date": "requestDate",
    "request type": "requestType",
    period: "period",
    days: "days",
    hours: "hours",
    trenutno: "current",
    current: "current",
    requested: "requested",
    status: "status",
    "confirmed by": "confirmedBy",
    notes: "notes",
}

const REQUIRED_COLUMNS: UrnikNetRequestField[] = [
    "no",
    "requestDate",
    "requestType",
    "period",
    "days",
    "hours",
    "current",
    "requested",
    "status",
    "confirmedBy",
    "notes",
]

const NAMED_ENTITIES: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&apos;": "'",
}

export interface UrnikNetRequestsParseResult {
    success: boolean
    data?: UrnikNetRequest[]
    error?: string
    structureValid: boolean
}

function decodeHtmlEntities(text: string): string {
    return text
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, decimal) => String.fromCharCode(parseInt(decimal, 10)))
        .replace(/&(nbsp|amp|lt|gt|quot|apos);/g, (_, name) => NAMED_ENTITIES[`&${name};`])
}

function cleanCellText(cellHtml: string): string {
    return decodeHtmlEntities(
        cellHtml.replace(/<button[\s\S]*?<\/button>/gi, "").replace(/<[^>]*>/g, " ")
    )
        .replace(/\s+/g, " ")
        .trim()
}

function buildRequestsUrl(year: number, monthIndex: number, useMonth: boolean): string {
    const params = new URLSearchParams({
        handler: "LoadRequests",
        year: String(year),
        month: String(monthIndex),
        um: String(useMonth),
    })

    return `https://urnik.net/App/MyRequests/MyRequests?${params.toString()}`
}

export function buildUrnikNetRequestsUrl(month?: string): string {
    const parsedMonth = month ? /^(\d{4})-(\d{2})$/.exec(month) : null
    const now = new Date()
    const year = parsedMonth ? Number(parsedMonth[1]) : now.getFullYear()
    const monthIndex = parsedMonth ? Number(parsedMonth[2]) - 1 : now.getMonth()

    return buildRequestsUrl(year, monthIndex, parsedMonth !== null)
}

export function buildUrnikNetRequestsYearUrl(year: number): string {
    return buildRequestsUrl(year, 0, false)
}

export function parseUrnikNetRequestsHtml(html: string): UrnikNetRequestsParseResult {
    try {
        const tableMatch = html.match(REQUESTS_TABLE_REGEX)
        if (!tableMatch) {
            return {
                success: false,
                error: "Requests table with class 'to-table' not found - HTML structure may have changed",
                structureValid: false,
            }
        }

        const theadMatch = tableMatch[1].match(/<thead>([\s\S]*?)<\/thead>/i)
        if (!theadMatch) {
            return {
                success: false,
                error: "Table header not found - HTML structure may have changed",
                structureValid: false,
            }
        }

        const headerCells = [...theadMatch[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)]
        const headerTexts = headerCells.map((match) => cleanCellText(match[1]).toLowerCase())

        const columnIndexes = new Map<UrnikNetRequestField, number>()
        headerTexts.forEach((text, index) => {
            const field = HEADER_FIELD_BY_LABEL[text]
            if (field && !columnIndexes.has(field)) {
                columnIndexes.set(field, index)
            }
        })

        const missingColumns = REQUIRED_COLUMNS.filter((field) => !columnIndexes.has(field))
        if (missingColumns.length > 0) {
            return {
                success: false,
                error: `Table headers changed - missing columns: ${missingColumns.join(", ")}`,
                structureValid: false,
            }
        }

        const tbodyMatch = tableMatch[1].match(/<tbody>([\s\S]*?)<\/tbody>/i)
        if (!tbodyMatch) {
            return {
                success: false,
                error: "Table body not found - HTML structure may have changed",
                structureValid: false,
            }
        }

        const requests: UrnikNetRequest[] = []
        const actionColumnIndex = headerCells.length - 1

        for (const rowMatch of tbodyMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
            const cellMatches = [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)]
            if (cellMatches.length < headerCells.length) {
                continue
            }

            const getCellText = (field: UrnikNetRequestField): string => {
                const index = columnIndexes.get(field)
                if (index === undefined) {
                    return ""
                }

                return cleanCellText(cellMatches[index]?.[1] ?? "")
            }

            requests.push({
                no: getCellText("no"),
                requestDate: getCellText("requestDate"),
                requestType: getCellText("requestType"),
                period: getCellText("period"),
                days: getCellText("days"),
                hours: getCellText("hours"),
                current: getCellText("current"),
                requested: getCellText("requested"),
                status: getCellText("status"),
                confirmedBy: getCellText("confirmedBy"),
                notes: getCellText("notes"),
                hasActions: (cellMatches[actionColumnIndex]?.[1] ?? "").includes("<button"),
            })
        }

        return {
            success: true,
            data: requests,
            structureValid: true,
        }
    } catch (error) {
        return {
            success: false,
            error: getErrorMessage(error, "Failed to parse requests HTML"),
            structureValid: false,
        }
    }
}

export function extractTrackingStatuses(
    requests: UrnikNetRequest[]
): Array<{ trackingId: string; status: string }> {
    const statuses: Array<{ trackingId: string; status: string }> = []

    for (const request of requests) {
        const match = TRACKING_ID_REGEX.exec(request.notes)
        if (match) {
            statuses.push({ trackingId: match[1], status: request.status })
        }
    }

    return statuses
}
