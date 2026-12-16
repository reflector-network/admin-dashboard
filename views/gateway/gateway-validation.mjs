import {minNodeVersion} from './node-version.mjs'

export const duplicateGatewayText = 'Gateway with the same address has been already registered'

/**
 * Reads the address of a gateway typed as an IP and a port
 * @param {string} ip - the IPv4 address as typed
 * @param {string} port - the port as typed
 * @return {{url: string}|{refusal: string}}
 */
export function readGatewayAddress(ip, port) {
    const ipParts = ip.split('.').map(p => parseInt(p, 10))
    if (ipParts.length !== 4 || ipParts.some(p => isNaN(p) || p < 0 || p > 255))
        return {refusal: 'Invalid IP address'}
    const parsedPort = parseInt(port, 10)
    if (!parsedPort || parsedPort < 1 || parsedPort > 65535)
        return {refusal: 'Invalid server port number'}
    return {url: `http://${ip}:${port}`}
}

/**
 * The check of the list a key change switches to: one request in the orchestrator's adding mode, which sends signed
 * requests only and never key 1, so a gateway passes only when it takes a request signed with key 2. No cache is kept
 * @param {function} post - sends the urls, the keys and the adding flag to the orchestrator's validate-gateways route
 * @param {string[]} gateways - the addresses to check
 * @param {{validationKey: string, signingKey: string}} keys - the keys of the next challenge
 * @return {Promise<{statuses: Object<string, string>, kinds: Object<string, ('new'|'old'|null)>, failed: boolean}>}
 */
export async function checkSwitchList(post, gateways, keys) {
    const statuses = {}
    const kinds = {}
    if (!gateways.length)
        return {statuses, kinds, failed: false}
    try {
        const answer = await post(gateways, keys, true)
        for (const [gateway, result] of Object.entries(answer)) {
            statuses[gateway] = result.error ? `${result.status} (${result.error})` : result.status
            kinds[gateway] = result.kind === 'new' || result.kind === 'old' ? result.kind : null
        }
        return {statuses, kinds, failed: false}
    } catch (e) {
        console.error(e)
        for (const gateway of gateways) {
            statuses[gateway] = `unknown (${e?.message || 'validation request failed'})`
            kinds[gateway] = null
        }
        return {statuses, kinds, failed: true}
    }
}

/**
 * Builds the gateway validation used by the gateway list. A gateway that validated as healthy is remembered for the
 * rest of the session, by both keys and its url, and is not probed again: every probe hands the keys to the
 * orchestrator, so one that is not needed is not made. Any other status is checked again on the next view. A healthy
 * gateway is also a new one, so a remembered gateway is new
 * @param {function(string[], {validationKey: string, signingKey: string}, boolean): Promise<Object<string, {status: string, error: string, kind: (string|undefined)}>>} post
 * - sends the urls, the keys and the adding flag to the orchestrator's validate-gateways route
 * @return {{validateGateways: function, checkGateways: function}} validateGateways(gateways, keys) maps each url to the
 * text shown next to it; checkGateways(gateways, keys, {fresh}) gives those texts as `statuses` and, as `kinds`, whether
 * the orchestrator found each gateway 'new' or 'old' (null when it could not tell), and `failed`: true when the request to
 * the orchestrator failed. A fresh check asks about every
 * gateway, also a remembered one, and forgets a gateway that is no longer healthy
 */
export function createGatewayValidation(post) {
    const healthy = new Set()
    const cacheKey = (gateway, {validationKey, signingKey}) => `${validationKey}\n${signingKey}\n${gateway}`

    async function checkGateways(gateways, keys, {fresh = false} = {}) {
        const statuses = {}
        const kinds = {}
        const gatewaysToValidate = []
        let failed = false
        for (const gateway of gateways) {
            if (!fresh && healthy.has(cacheKey(gateway, keys))) {
                statuses[gateway] = 'healthy'
                kinds[gateway] = 'new'
            } else {
                gatewaysToValidate.push(gateway)
            }
        }
        if (!gatewaysToValidate.length)
            return {statuses, kinds, failed}
        try {
            const validationResult = await post(gatewaysToValidate, keys, false)
            for (const [gateway, result] of Object.entries(validationResult)) {
                let status = result.status
                if (result.error) {
                    status += ` (${result.error})`
                }
                statuses[gateway] = status
                kinds[gateway] = result.kind === 'new' || result.kind === 'old' ? result.kind : null
                if (status === 'healthy') {
                    healthy.add(cacheKey(gateway, keys))
                } else {
                    healthy.delete(cacheKey(gateway, keys))
                }
            }
        } catch (e) {
            console.error(e)
            failed = true
            //the orchestrator's reason, for example a url the gateway rules refuse, instead of a bare failure
            for (const gateway of gatewaysToValidate) {
                statuses[gateway] = `unknown (${e?.message || 'validation request failed'})`
                kinds[gateway] = null
                if (fresh) {
                    healthy.delete(cacheKey(gateway, keys))
                }
            }
        }
        return {statuses, kinds, failed}
    }

    async function validateGateways(gateways, keys) {
        return (await checkGateways(gateways, keys)).statuses
    }

    return {validateGateways, checkGateways}
}

/**
 * Checks a gateway that is about to be added to the list. The orchestrator is asked to probe it as one that is being
 * added: with requests signed with key 2 only, so the gateway passes only when it runs 1.2.0 or later and was created
 * with the script of key 2, and no key is sent to it. The orchestrator also refuses the check while the node is older
 * than the lowest node version
 * @param {function(string[], {validationKey: string, signingKey: string}, boolean): Promise<Object<string, {status: string, error: string}>>} post
 * - sends the urls, the keys and the adding flag to the orchestrator's validate-gateways route
 * @param {string} gateway - url of the gateway
 * @param {{validationKey: string, signingKey: string}} keys - the node's gateway keys
 * @return {Promise<string|null>} null when the gateway may be added, otherwise the reason why it may not
 */
export async function checkGatewayToAdd(post, gateway, keys) {
    return (await requestAddCheck(post, gateway, keys)).refusal
}

//the orchestrator's 401 for a caller whose key is not in the cluster config. A refused request reaches the dashboard as
//the text of the orchestrator's answer only (readApiResponse), so this refusal is told apart by its whole text
export const unknownNodeRefusal = 'Unauthorized. Pubkey is not registered'

/**
 * Decides what "Add" does with a gateway. A gateway the orchestrator found healthy is added once the operator confirms;
 * any other outcome refuses it, with the reason. The one exception is the first setup, where the node may not be in the
 * cluster config yet: the orchestrator refuses every request of a key it does not know, so it cannot check the gateway,
 * and the operator is asked whether to add it without the check
 * @param {function(string[], {validationKey: string, signingKey: string}, boolean): Promise<Object<string, {status: string, error: string}>>} post
 * - sends the urls, the keys and the adding flag to the orchestrator's validate-gateways route
 * @param {string} gateway - url of the gateway
 * @param {{validationKey: string, signingKey: string}} keys - the node's gateway keys
 * @param {boolean} [firstSetup] - the first setup, where a node the orchestrator does not know may add a gateway unchecked
 * @return {Promise<{refusal: string}|{question: string}>} the reason the gateway is not added, or the question the
 * operator confirms to add it
 */
export async function decideGatewayToAdd(post, gateway, keys, firstSetup = false) {
    const {refusal, unknownNode} = await requestAddCheck(post, gateway, keys)
    if (!refusal)
        return {question: `Add ${gateway} to the gateway list?`}
    if (firstSetup && unknownNode)
        return {question: `The orchestrator does not know this node yet, so it could not check the gateway. Add ${gateway} without the check?`}
    return {refusal}
}

/**
 * The list to save once the operator confirmed a gateway: the list as it is at that moment, with the gateway at its
 * end. A check takes seconds, and the list read at the click may have changed since; saving that one would drop a
 * gateway added meanwhile or bring back one removed meanwhile
 * @param {string[]} gateways - the list as it is now; it is not changed
 * @param {string} gateway - url of the gateway
 * @param {{refusal: string}|{question: string}} outcome - what decideGatewayToAdd gave for the gateway
 * @return {string[]|null} the list to save; null when the gateway was refused or the list already holds it
 */
export function listWithGateway(gateways, gateway, outcome) {
    if (!outcome?.question || outcome.refusal || gateways.includes(gateway))
        return null
    return [...gateways, gateway]
}

/**
 * The list to save once the operator confirmed the removal of a gateway: the list as it is at that moment, without the
 * gateway. A gateway that is no longer in the list was removed elsewhere, and nothing else may be removed in its place
 * @param {string[]} gateways - the list as it is now; it is not changed
 * @param {string} gateway - url of the gateway to remove
 * @return {string[]|null} the list to save; null when the gateway is not in the list
 */
export function listWithoutGateway(gateways, gateway) {
    const index = gateways.indexOf(gateway)
    if (index < 0)
        return null
    return [...gateways.slice(0, index), ...gateways.slice(index + 1)]
}

/**
 * @param {function} post - see checkGatewayToAdd
 * @param {string} gateway - url of the gateway
 * @param {{validationKey: string, signingKey: string}} keys - the node's gateway keys
 * @return {Promise<{refusal: (string|null), unknownNode: boolean}>} the reason the gateway may not be added, null when it
 * may; unknownNode when the request itself was refused because the orchestrator does not know the caller's key, which
 * a gateway's own reason never counts as
 */
async function requestAddCheck(post, gateway, keys) {
    let answer
    try {
        answer = await post([gateway], keys, true)
    } catch (e) {
        const refusal = e?.message || 'validation request failed'
        return {refusal, unknownNode: refusal === unknownNodeRefusal}
    }
    const {status = 'not validated', error} = answer?.[gateway] || {}
    if (status === 'healthy' && !error)
        return {refusal: null, unknownNode: false}
    return {refusal: error || `The gateway is ${status}, not healthy`, unknownNode: false}
}

/**
 * The line shown under a gateway that runs a version older than 1.2.0: such a gateway is replaced on its server, at the
 * same address, which a node that is too old for a new gateway has to be updated for first. While the node's version is
 * not known no way to replace it is shown: the replacement runs the script of a new gateway, which a node below the
 * lowest version cannot use
 * @param {string} [status] - the text validateGateways gives for the gateway
 * @param {'offered'|'waiting'|'tooOld'} offer - what gatewayOffer gives for the node's version
 * @return {string|null} null for a gateway that is not outdated, and while the node's version is not known
 */
export function describeReplacement(status, offer) {
    if (typeof status !== 'string' || !status.startsWith('outdated'))
        return null
    if (offer === 'tooOld')
        return `Update the node to ${minNodeVersion} or later, then replace this gateway.`
    if (offer !== 'offered')
        return null
    return 'To replace it, remove the old container on its server and run the docker run line of the script under "Add gateway". The address stays in the list.'
}
