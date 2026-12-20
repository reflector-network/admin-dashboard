const linePrefix = 'Data fetch, '

function readLines(list) {
    if (!Array.isArray(list))
        return []
    return list.filter(line => typeof line === 'string').map(line => linePrefix + line)
}

//Fetch issues the orchestrator reports for one node.
//An orchestrator that sends none, or a malformed answer, gives an empty list.
export function readNodeFetchIssues(statistics, pubkey) {
    const nodes = statistics?.fetchIssues?.nodes
    if (!nodes || typeof nodes !== 'object' || !Object.hasOwn(nodes, pubkey))
        return []
    return readLines(nodes[pubkey])
}

//Fetch issues the orchestrator reports for the whole cluster.
export function readClusterFetchIssues(statistics) {
    return readLines(statistics?.fetchIssues?.cluster)
}

const dash = '–'
const countColumns = ['failed', 'late']
const durationColumns = ['last', 'median', 'slowest']

//Milliseconds as seconds with one decimal; anything that is not a finite number as a dash.
export function formatDuration(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms))
        return dash
    return (ms / 1000).toFixed(1) + ' s'
}

//Gateway numbers of a node as "1 of 3", "none" when no gateway is configured, a dash without numbers.
export function formatGateways(gateways) {
    if (!gateways || typeof gateways !== 'object')
        return dash
    const {configured, answering} = gateways
    if (!Number.isFinite(configured) || !Number.isFinite(answering))
        return dash
    if (configured === 0)
        return 'none'
    return `${answering} of ${configured}`
}

export const gatewayLockTitles = {
    closed: 'This node sends its gateways only signed and encrypted data',
    open: 'This node may still send a gateway its key and unencrypted data'
}

//'closed' when the node sends its gateways only signed and encrypted data, 'open' when it may not, null without gateway numbers.
export function readGatewayLock(gateways) {
    if (formatGateways(gateways) === dash || gateways.configured === 0)
        return null
    return gateways.signedOnly === true ? 'closed' : 'open'
}

function formatCount(count) {
    return typeof count === 'number' && Number.isFinite(count) ? String(count) : dash
}

function readRow(row, withGateways) {
    const cells = []
    if (withGateways)
        cells.push(formatGateways(row.gateways))
    for (const column of durationColumns) {
        cells.push(formatDuration(row[column]))
    }
    for (const column of countColumns) {
        cells.push(formatCount(row[column]))
    }
    const result = {pubkey: row.pubkey, issue: row.issue === true}
    if (withGateways)
        result.lock = readGatewayLock(row.gateways)
    result.cells = cells
    return result
}

//The time a table was built, as the UTC time of day; an empty string when there is no usable timestamp.
export function formatTableTime(timestamp) {
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0)
        return ''
    const date = new Date(timestamp)
    if (Number.isNaN(date.getTime()))
        return ''
    return date.toISOString().substring(11, 19) + ' UTC'
}

//True for an answer that can be read as a table: an object, not a list, without an error.
export function isDataFetchAnswer(res) {
    return !!res && typeof res === 'object' && !Array.isArray(res) && !res.error
}

//The answer of the orchestrator as text for the table, one entry per source that has a list of rows.
//A refusal or a malformed answer gives an empty list.
export function readDataFetchSections(res) {
    if (!res || !Array.isArray(res.sections))
        return []
    const sections = []
    for (const section of res.sections) {
        if (!section || !Array.isArray(section.rows))
            continue
        const label = typeof section.label === 'string' ? section.label : section.source
        if (typeof label !== 'string')
            continue
        const rows = section.rows.filter(row => row && typeof row === 'object' && typeof row.pubkey === 'string')
        const withGateways = rows.some(row => Object.hasOwn(row, 'gateways'))
        sections.push({
            label,
            columns: [...(withGateways ? ['gateways'] : []), ...durationColumns, ...countColumns],
            rows: rows.map(row => readRow(row, withGateways)),
            clusterMedian: formatDuration(section.clusterMedian)
        })
    }
    return sections
}
