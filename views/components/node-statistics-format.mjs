import {contractTypeTitle} from './contract-labels.mjs'

//One node's statistics as the page reads them. The orchestrator checks a node's record before it serves it, but the page
//does not rely on that: a missing or wrong field becomes null and shows as n/a, and never stops the page.

function isRecord(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function readNumber(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readText(value) {
    return typeof value === 'string' ? value : null
}

function readStrings(list) {
    return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []
}

function readContract(key, entry) {
    return {
        contractId: readText(entry.contractId) ?? readText(entry.oracleId) ?? key,
        type: readText(entry.type),
        isInitialized: typeof entry.isInitialized === 'boolean' ? entry.isInitialized : null,
        lastOracleTimestamp: readNumber(entry.lastOracleTimestamp),
        totalProcessed: readNumber(entry.totalProcessed),
        syncDataHash: readText(entry.syncDataHash),
        lastSubscriptionId: readNumber(entry.lastSubscriptionId)
    }
}

//Contracts of a record, from contractStatistics, else from the legacy oracleStatistics. Entries that are no objects are skipped.
function readContracts(stat) {
    const source = isRecord(stat.contractStatistics) ? stat.contractStatistics : stat.oracleStatistics
    if (!isRecord(source))
        return []
    return Object.entries(source).filter(([, entry]) => isRecord(entry)).map(([key, entry]) => readContract(key, entry))
}

//The checked shape of one node's record. connectedNodes and disconnectedNodes are null when the node sent no list of
//connected nodes, so the page can tell "no data" from "none".
export function readNodeStatistics(stat, allNodes, pubkey) {
    const record = isRecord(stat) ? stat : {}
    const nodes = readStrings(allNodes)
    const connectedNodes = Array.isArray(record.connectedNodes) ? readStrings(record.connectedNodes) : null
    let disconnectedNodes = null
    if (connectedNodes)
        disconnectedNodes = connectedNodes.length === nodes.length - 1 ? [] :
            nodes.filter(node => node !== pubkey && !connectedNodes.includes(node))
    return {
        version: readText(record.version),
        startTime: readNumber(record.startTime),
        totalProcessed: readNumber(record.totalProcessed),
        submittedTransactions: readNumber(record.submittedTransactions),
        connectedNodes,
        disconnectedNodes,
        contracts: readContracts(record),
        connectionIssues: readStrings(record.connectionIssues),
        timeshift: readNumber(record.timeshift) ?? 0
    }
}

//The type of a contract in the served statistics, or null while the orchestrator has not sent its info yet. An entry
//without a usable type is a price oracle: the config stores a legacy oracle without one.
export function readContractType(data, id) {
    const info = data?.contractsInfo?.[id]
    if (!info || typeof info !== 'object')
        return null
    return typeof info.type === 'string' ? info.type : 'oracle'
}

//A checked value for display: n/a for null. A zero stays a zero.
export function formatStatValue(value) {
    return value === null || value === undefined ? 'n/a' : String(value)
}

//The label of a contract type, or null for a contract without a type: it is drawn with no label, not as an oracle.
export function typeTitle(type) {
    return typeof type === 'string' ? contractTypeTitle(type) : null
}
