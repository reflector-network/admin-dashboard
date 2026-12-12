//The storage entry of a key change that was started and not finished: the challenge the node used when it started, and
//the next one. Only challenges are kept, never a key: the keys are made from a challenge with the wallet when needed
export const keyChangeStorageKey = 'gateway_key_change'

//the texts of the key change
export const keyChangeTexts = {
    intro: 'A new challenge changes both keys of the node. Gateways from 1.1.0 on hold two keys at once, so they are changed without downtime. A gateway before 1.1.0 holds one key and cannot follow: replace such gateways with new ones first.',
    step1: 'Re-create every gateway with the new key and the current one',
    step2: 'Switch the node to the new key',
    confirmSwitch: 'Switch the node to the new key? Do this only after every gateway has been re-created with the script above.',
    step3: 'Re-create every gateway once more with the script under "Add gateway", which then holds the new key only.',
    //shown in place of "Add gateway" while the list is frozen
    frozenList: 'Finish or cancel the key change to add or remove gateways.',
    //shown once the node has switched to the new key: step 3 is still to be done
    switched: 'The node uses the new gateway key. Now re-create every gateway once more with the script under "Add gateway", so that the old key stops working.'
}

/**
 * What the gateway list shows of the key change. A key change is made on the main gateway page only, never in the
 * first setup, for a list that holds a gateway, and with the node's keys at hand. Each of its scripts makes a gateway
 * that takes requests signed with key 2 only, so a node too old for such a gateway gets no key change, as it gets no
 * "Add gateway", and while the node's version is not known no change is started. A change that is open stays while the
 * version is not known, so that a reload in the middle of a change does not lose it. No change starts while an add
 * check runs; a change that is open stays, and does not switch the node until the check ends
 * @param {{mainPage: boolean, gateways: string[], keys: ({validationKey: string, signingKey: string}|null|false),
 * offer: ('offered'|'waiting'|'tooOld'), checking: boolean, open: boolean}} state - mainPage: the page that can switch
 * the node to another challenge; keys: null while the wallet makes them, false once it refused; offer: what gatewayOffer
 * gives for the node's version; open: a change was started
 * @return {'link'|'change'|null} the link that starts a change, the change that was started, or nothing
 */
export function showKeyChange({mainPage, gateways, keys, offer, checking, open}) {
    if (!mainPage || !Array.isArray(gateways) || !gateways.length || !keys || offer === 'tooOld')
        return null
    if (open)
        return 'change'
    return checking || offer !== 'offered' ? null : 'link'
}

/**
 * What a switch to the next challenge whose save failed turns out to be, once the node's gateway state has been read
 * again: the save may have reached the node and only its answer been lost on the way back
 * @param {string} nextChallenge - the challenge the node was to be switched to
 * @param {{challenge: string}|null} [reloaded] - the node's state read after the failure, as readGatewaysState gives it;
 * null when it could not be read
 * @return {'switched'|'failed'} switched when the node uses the next challenge, which counts as a switch that succeeded
 */
export function readFailedSwitch(nextChallenge, reloaded) {
    if (typeof nextChallenge !== 'string' || !nextChallenge)
        return 'failed'
    return reloaded?.challenge === nextChallenge ? 'switched' : 'failed'
}

/**
 * Why the node is not switched to the new key, from a check of its gateway list made at the switch. An outdated gateway
 * holds one key and cannot be given the new one beside it, so after the switch it refuses the node, and a node whose
 * gateways are all outdated loses every one of them. While a change is open such a gateway is replaced with the script
 * of step 1, the only script the page shows then. A list that could not be checked may hold such a gateway, so it
 * refuses the switch as well
 * @param {string[]} gateways - the node's gateway list
 * @param {Object<string, string>|null} [statuses] - the text validateGateways gives for each gateway, from a check made
 * at the switch
 * @return {string|null} the reason the node is not switched; null when it may be
 */
export function describeSwitchRefusal(gateways, statuses) {
    const statusOf = gateway => statuses?.[gateway]
    const outdated = gateways.filter(gateway => typeof statusOf(gateway) === 'string' && statusOf(gateway).startsWith('outdated'))
    if (outdated.length)
        return `The node was not switched. An outdated gateway holds one key and would refuse the node after the switch. Replace it first with the script of step 1: ${outdated.join(', ')}`
    const unchecked = gateways.some(gateway => typeof statusOf(gateway) !== 'string' || statusOf(gateway).startsWith('unknown'))
    if (unchecked)
        return 'The node was not switched: its gateways could not be checked, and an outdated gateway would refuse the node after the switch. Try again.'
    return null
}

/**
 * Whether the gateway list is frozen: while a key change is shown, no gateway is added or removed. This holds from the
 * moment the change opens, also when it is picked up again after a reload, until it is cancelled or the switch has been
 * saved and the list loaded again. A list saved in the moment around the switch would carry the old challenge and
 * switch the node back, and a gateway added during the change would get the script of the current key only
 * @param {{mainPage: boolean, gateways: string[], keys: ({validationKey: string, signingKey: string}|null|false),
 * offer: ('offered'|'waiting'|'tooOld'), checking: boolean, open: boolean}} state - as for showKeyChange
 * @return {boolean}
 */
export function isListFrozen(state) {
    return showKeyChange(state) === 'change'
}

/**
 * The keys the step-1 script gives a gateway: the new key 2 and the current key 2, which a gateway from 1.1.0 on holds
 * side by side. Key 1 is never in a script
 * @param {{signingKey: string}|null|false} nextKeys - the keys of the next challenge
 * @param {{signingKey: string}|null|false} keys - the keys of the node's current challenge
 * @return {string[]|null} null until both keys 2 are at hand
 */
export function changeScriptKeys(nextKeys, keys) {
    if (!nextKeys?.signingKey || !keys?.signingKey)
        return null
    return [nextKeys.signingKey, keys.signingKey]
}

/**
 * The next challenge of a key change started from the node's current challenge, kept across reloads until the node
 * has switched to it or the change is cancelled: gateways re-created with a key of a challenge that got lost would have
 * to be re-created again. A change whose next challenge the node already uses is finished and is forgotten; one started
 * from another challenge, for example on another node, is left as it is
 * @param {Storage} storage - localStorage
 * @param {string} challenge - the node's current challenge
 * @return {string|null}
 */
export function readKeyChange(storage, challenge) {
    const change = readEntry(storage)
    if (!change || !challenge)
        return null
    if (change.from === challenge)
        return change.next
    if (change.next === challenge) {
        endKeyChange(storage)
    }
    return null
}

/**
 * Starts a key change from the node's current challenge, or picks up the one started from it
 * @param {Storage} storage - localStorage
 * @param {string} challenge - the node's current challenge
 * @param {function(number): Uint8Array} [randomBytes] - random bytes of the given length
 * @return {string} the next challenge: 32 random bytes in base64
 */
export function startKeyChange(storage, challenge, randomBytes = defaultRandomBytes) {
    const started = readKeyChange(storage, challenge)
    if (started)
        return started
    const next = Buffer.from(randomBytes(32)).toString('base64')
    storage.setItem(keyChangeStorageKey, JSON.stringify({from: challenge, next}))
    return next
}

/**
 * Forgets the key change, once the node has switched or the change is cancelled
 * @param {Storage} storage - localStorage
 */
export function endKeyChange(storage) {
    storage.removeItem(keyChangeStorageKey)
}

/**
 * @param {Storage} storage - localStorage
 * @return {{from: string, next: string}|null} null when there is no entry; an unreadable one is forgotten
 */
function readEntry(storage) {
    const value = storage.getItem(keyChangeStorageKey)
    if (value === null || value === undefined)
        return null
    let change
    try {
        change = JSON.parse(value)
    } catch (e) {
        change = null
    }
    if (typeof change?.from !== 'string' || !change.from || typeof change.next !== 'string' || !change.next) {
        endKeyChange(storage)
        return null
    }
    return {from: change.from, next: change.next}
}

function defaultRandomBytes(size) {
    return globalThis.crypto.getRandomValues(new Uint8Array(size))
}
