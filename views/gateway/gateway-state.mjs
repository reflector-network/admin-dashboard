import {challengeTexts} from './challenge-form.mjs'

/**
 * Reads a node's GATEWAYS_GET answer. `unusable` means the node holds a gateway list and can use none of it: every entry
 * is refused, or its gateways.json could not be read. It then sends no webhooks and fetches no exchanges prices until the
 * list is fixed. After an unreadable file the node reports one empty entry, which is not a gateway to list. `noConfig`
 * is set only by a successful answer that carries neither a challenge nor a gateway: a node with nothing configured
 * still answers with a challenge, so only such an answer calls for the initial setup screen
 * @param {{urls: (string[]|null), challenge: string, unusable: boolean}} res - orchestrator response
 * the node's signedOnly flag is passed on only when it is a boolean; an older node has none, and then it is undefined
 * @return {{gateways: string[], challenge: string, unusable: boolean, noConfig: boolean, signedOnly: (boolean|undefined)}}
 * @throws {Error} when the challenge is not a non-empty string, unless the answer has no challenge and no gateway
 */
export function readGatewaysState(res) {
    const urls = Array.isArray(res?.urls) ? res.urls : []
    const gateways = urls.filter(url => typeof url === 'string' && url.length > 0)
    const hasChallenge = typeof res?.challenge === 'string' && res.challenge.length > 0
    //an answer with a challenge that is not text is a failed load; only an answer with no challenge and no gateway is
    //a node with nothing configured
    if (!hasChallenge && !(res?.challenge === undefined && gateways.length === 0))
        throw new Error(challengeTexts.notText)
    return {
        gateways,
        challenge: res?.challenge,
        unusable: res?.unusable === true,
        noConfig: !hasChallenge,
        signedOnly: typeof res?.signedOnly === 'boolean' ? res.signedOnly : undefined
    }
}

/**
 * The body of a gateway list save. The flag goes along only when it is a boolean: the node refuses the whole list for
 * any other value, and a node that does not report the flag gets the body it always got
 * @param {{challenge: string, urls: string[], signedOnly: (boolean|undefined)}} list
 * @return {{challenge: string, urls: string[], signedOnly: (boolean|undefined)}}
 */
export function gatewaysBody({challenge, urls, signedOnly}) {
    const body = {challenge, urls}
    if (typeof signedOnly === 'boolean')
        body.signedOnly = signedOnly
    return body
}

//shown when the main gateway page was about to save a list or switch the key and found that the node uses another
//challenge, or reports another flag than the one the page worked from
export const changedElsewhereNotice = 'The gateway settings of the node were changed elsewhere. The page shows them now; repeat the action if it is still needed.'

/**
 * Whether the main gateway page may save a gateway list. A saved list carries the challenge the page holds, and the
 * node takes it with the list: a page that still holds an old challenge, in another tab or on another device, or after
 * a key switch whose answer was lost, would switch the node back to it, and every gateway re-created for the new key
 * would then refuse the node. So the node's state is read again just before the save, and the list is saved only while
 * the node uses the page's challenge and reports the flag the page worked from
 * @param {string} challenge - the challenge the page holds
 * @param {{challenge: string, signedOnly: (boolean|undefined)}|null} [reloaded] - the node's state as readGatewaysState
 * gives it, read just before the save; null when it could not be read
 * @param {boolean} [signedOnly] - the flag the save carries; undefined when the page computed none. A save without one
 * is refused when the node reports a flag now
 * @param {boolean} [pageSignedOnly] - the node's flag as the page holds it; undefined for a node that reported none. A
 * node that reports a boolean flag now, other than this one, was changed elsewhere and nothing is saved
 * @return {boolean}
 */
export function maySaveList(challenge, reloaded, signedOnly, pageSignedOnly) {
    if (!reloaded || reloaded.challenge !== challenge)
        return false
    if (typeof reloaded.signedOnly === 'boolean' && reloaded.signedOnly !== pageSignedOnly)
        return false
    //a node that reports the flag now, which the page did not know when it computed the save, would have its flag cleared
    return !(typeof reloaded.signedOnly === 'boolean' && typeof signedOnly !== 'boolean')
}

/**
 * Reads a refused or failed GATEWAYS_GET. A refusal, for example a node that is not connected, says nothing about the
 * node's configuration, so it never leads to the initial setup screen, which would invite a new config for a node that
 * already has one
 * @param {Error} [e] - the rejection
 * @return {{loadError: string, noConfig: boolean}}
 */
export function readGatewaysFailure(e) {
    return {loadError: e?.message || 'Request failed', noConfig: false}
}

/**
 * The warning shown for an unusable gateway list. Listed entries mean every configured gateway was refused; no listed
 * entry means the node could not read its gateways.json and reported only a blank placeholder
 * @param {{gateways: string[], unusable: boolean}} state - state from readGatewaysState
 * @return {string|null}
 */
export function describeUnusable(state) {
    if (!state?.unusable)
        return null
    const effect = 'This node cannot use any gateway in its list, so it sends no webhooks and fetches no exchanges prices until the list is fixed.'
    if (state.gateways?.length > 0)
        return effect + ' Every configured gateway was refused; replace or remove the refused entries.'
    return effect + ' The node could not read its gateway list; push a valid list.'
}
