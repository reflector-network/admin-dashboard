import {toSortedJson} from './sorted-json.mjs'

/**
 * SHA-256 of a text, over its UTF-8 bytes, with WebCrypto
 * @param {string} text - the text to hash
 * @return {Promise<string>} 64 hex characters
 */
export async function sha256Hex(text) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The hash of a config, computed as the shared model's getHash does: SHA-256 over the JSON of the config with its keys
 * sorted. The page computes it from the object it shows and signs
 * @param {{}} config - the config as the page shows and signs it
 * @return {Promise<string>}
 */
export function computeConfigHash(config) {
    return sha256Hex(toSortedJson(config))
}

/**
 * The hash a config signature signs, as the shared getSignaturePayloadHash builds it: the signer's key and a colon, then
 * the JSON of the config with the nonce added, rejected: true added for a rejection only, and keys sorted
 * @param {{}} config - the config signed
 * @param {string} pubkey - the signer's public key
 * @param {number} nonce - the signer's signing time
 * @param {boolean} [rejected] - true for a rejection
 * @return {Promise<string>}
 */
export function computeSignaturePayloadHash(config, pubkey, nonce, rejected) {
    return sha256Hex(pubkey + ':' + toSortedJson({...config, nonce, ...(rejected ? {rejected: true} : {})}))
}

/**
 * The page's own hashes of the two configs of a GET /config answer. The hash fields of the answer are never read
 * @param {{currentConfig: ?{config: {config: {}}}, pendingConfig: ?{config: {config: {}}}}} configuration - GET /config response
 * @return {Promise<{current: ?string, pending: ?string}>}
 */
export async function computeConfigurationHashes(configuration) {
    const current = configuration?.currentConfig?.config?.config
    const pending = configuration?.pendingConfig?.config?.config
    return {
        current: current ? await computeConfigHash(current) : null,
        pending: pending ? await computeConfigHash(pending) : null
    }
}

/**
 * The majority of a node set, as the shared library counts it
 * @param {number} n - the number of nodes
 * @return {number}
 */
export function getMajority(n) {
    return Math.floor(n / 2) + 1
}

function readEntries(signatures) {
    if (!Array.isArray(signatures))
        return []
    return signatures.filter(entry => !!entry && typeof entry === 'object' && typeof entry.pubkey === 'string')
}

async function verifies(config, entry, verify) {
    //the shared library signs only with a positive safe integer nonce
    if (!Number.isSafeInteger(entry.nonce) || entry.nonce <= 0)
        return false
    const payloadHash = await computeSignaturePayloadHash(config, entry.pubkey, entry.nonce, entry.rejected)
    return await verify(entry.pubkey, payloadHash, entry.signature) === true
}

/**
 * Counts the approvals of a config: entries that are not rejections, whose key is in the node set and that verify
 * against the config. A key with more than one entry counts zero
 * @param {{}} config - the config approved
 * @param {{pubkey: string, signature: string, nonce: number, rejected: boolean}[]} signatures - its signature entries
 * @param {function(string, string, string): boolean} verify - (pubkey, payload hash hex, signature hex)
 * @param {string[]} [nodeKeys] - the node set to count in; the config's own by default
 * @return {Promise<{approvals: number, majority: number, passes: boolean}>}
 */
export async function checkApprovals(config, signatures, verify, nodeKeys = Object.keys(config?.nodes || {})) {
    const entries = readEntries(signatures)
    const entryCount = new Map()
    for (const entry of entries) {
        entryCount.set(entry.pubkey, (entryCount.get(entry.pubkey) || 0) + 1)
    }
    const members = new Set(nodeKeys)
    let approvals = 0
    for (const entry of entries) {
        if (entry.rejected || !members.has(entry.pubkey) || entryCount.get(entry.pubkey) > 1)
            continue
        if (await verifies(config, entry, verify))
            approvals++
    }
    const majority = getMajority(nodeKeys.length)
    return {approvals, majority, passes: approvals >= majority}
}

/**
 * Reads the config history, newest first, page by page
 * @param {function(number): Promise<object[]>} fetchPage - gives one page of history records; pages start at 1
 * @param {number} [pageSize] - records per page
 * @param {number} [maxPages] - pages read at most
 * @return {Promise<object[]>} at most pageSize * maxPages records; reading stops at a page shorter than pageSize
 */
export async function readHistory(fetchPage, pageSize = 100, maxPages = 5) {
    const records = []
    for (let page = 1; page <= maxPages; page++) {
        const items = await fetchPage(page)
        if (!Array.isArray(items))
            throw new Error('The config history could not be read')
        records.push(...items)
        if (items.length < pageSize)
            break
    }
    return records
}

/**
 * The approval of a key in a config's signatures that is not a rejection and verifies
 * @param {{}} config - the config approved
 * @param {object[]} signatures - its signature entries
 * @param {string} publicKey - the key whose approval is looked for
 * @param {function(string, string, string): boolean} verify - (pubkey, payload hash hex, signature hex)
 * @return {Promise<?object>} the signature entry, or null
 */
export async function findOwnApproval(config, signatures, publicKey, verify) {
    for (const entry of readEntries(signatures)) {
        if (entry.pubkey !== publicKey || entry.rejected)
            continue
        if (await verifies(config, entry, verify))
            return entry
    }
    return null
}

/**
 * The config the key approved last: among the records that are not the excluded config, the one whose approval by the
 * key verifies and has the highest nonce, which is the operator's own signing time
 * @param {object[]} records - history records, newest first
 * @param {string} publicKey - the key whose approvals are looked for
 * @param {?string} excludeHash - the hash of the config a panel asks to sign
 * @param {function(string, string, string): boolean} verify - (pubkey, payload hash hex, signature hex)
 * @return {Promise<?{config: {}, hash: string, approvedAt: number}>}
 */
export async function findLastApprovedConfig(records, publicKey, excludeHash, verify) {
    let last = null
    for (const record of records || []) {
        const own = await findOwnApproval(record?.config, record?.signatures, publicKey, verify)
        if (!own || (last && !(own.nonce > last.approvedAt)))
            continue
        const hash = await computeConfigHash(record.config)
        if (hash === excludeHash)
            continue
        last = {config: record.config, hash, approvedAt: own.nonce}
    }
    return last
}
