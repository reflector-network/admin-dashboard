//the first node release that signs its requests to gateways. A new gateway takes signed requests only, so a node below
//this cannot use one. The orchestrator refuses adding a gateway for such a node; the dashboard only says so earlier
export const minNodeVersion = '0.14.0'

//shown in place of the links that add or replace gateways while the node is too old for a new gateway
export const nodeTooOldNotice = `Update the node to ${minNodeVersion} or later to add or replace gateways: new gateways take signed requests only.`

//shown under the script of the first setup
export const firstSetupScriptNote = `Gateways created with this script need node ${minNodeVersion} or later.`

//shown on the main gateway page in place of "Add gateway" while the node's version is not known
export const waitingForVersionNotice = `Waiting for the node's version. Adding and replacing gateways need node ${minNodeVersion} or later.`

//how often the main gateway page asks for the statistics again while it waits for the node's version, in milliseconds
export const versionRetryInterval = 15000

/**
 * @param {string} version - version text
 * @return {number[]|null} its first three numbers, or null when it does not start with three
 */
function versionNumbers(version) {
    const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version)
    return match ? match.slice(1).map(Number) : null
}

/**
 * Whether the node is too old for a new gateway. A version that is not known is not too old: what the gateway list
 * offers then is decided by gatewayOffer
 * @param {string|null|undefined} version - the version the node reports
 * @return {boolean} true when the first three numbers are below the lowest version, or cannot be read
 */
export function isNodeTooOld(version) {
    if (version === undefined || version === null || version === '')
        return false
    const actual = versionNumbers(String(version))
    if (!actual)
        return true
    const required = versionNumbers(minNodeVersion)
    for (let i = 0; i < 3; i++) {
        if (actual[i] !== required[i])
            return actual[i] < required[i]
    }
    return false
}

/**
 * What the gateway list offers of what makes a gateway that takes requests signed with key 2: "Add gateway" with its
 * script, the advice to replace an outdated gateway, and "Change gateway key".
 * On the main gateway page a version that is not known offers none of it: the version is missing when the node missed
 * the last statistics round, when the orchestrator restarted a moment ago, or when the statistics could not be loaded,
 * and a node below the lowest version loses every gateway replaced with that script. The page waits for the version
 * and asks for it again. The first setup cannot know the version: there adding is offered, and the orchestrator's check
 * when a gateway is added decides
 * @param {string|null|undefined} version - the version the node reports, as readNodeVersion gives it; an empty one is
 * not known
 * @param {boolean} mainPage - the main gateway page; false in the first setup
 * @return {'offered'|'waiting'|'tooOld'} everything is offered; nothing is offered while the page waits for the
 * version; nothing is offered because the node is too old
 */
export function gatewayOffer(version, mainPage) {
    const known = typeof version === 'string' && version.length > 0
    if (!known)
        return mainPage ? 'waiting' : 'offered'
    return isNodeTooOld(version) ? 'tooOld' : 'offered'
}

/**
 * The version of the signed-in operator's node, as the dashboard page shows it under "Software version"
 * @param {{nodeStatistics: Object<string, {version: string}|null>}} [statistics] - the orchestrator's open statistics
 * @param {string} pubkey - the signed-in operator's key, which is the node's key
 * @return {string|undefined} undefined while the statistics have not arrived, and for a node that is not in them, is
 * disconnected or reports no version
 */
export function readNodeVersion(statistics, pubkey) {
    const version = statistics?.nodeStatistics?.[pubkey]?.version
    return typeof version === 'string' ? version : undefined
}
