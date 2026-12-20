import {challengeTexts, isSignableChallenge, makeChallenge} from './challenge-form.mjs'
import {waitingForVersionNotice} from './node-version.mjs'
import {flagForCheckedList, runCheck} from './signed-only-save.mjs'
import {duplicateGatewayText} from './gateway-validation.mjs'

//The storage entry of a key change that was started and not finished: {from, next, urls?}, the challenge the node used
//when it started, the next one, and the address list of step 2 when it was edited. Never a key: the keys are made from a
//challenge with the wallet when needed
export const keyChangeStorageKey = 'gateway_key_change'

//the texts of the key change
export const keyChangeTexts = {
    intro: 'A new challenge changes both keys of the node. Each gateway holds one key: create every gateway with the script below, then switch the node. A gateway re-created at its address refuses the node\'s requests from its re-creation until the switch, so switch soon after the last one. Gateways created at new addresses avoid that: list their addresses under step 2 in place of the old ones, and the switch moves the node to them in one save. An outdated gateway (below 1.2.0) is replaced the same way.',
    step1: 'Create the gateways with the new key',
    step2: 'Choose the addresses the node switches to',
    addressesNote: 'The node is switched to the addresses below, and every one of them must take the new key. Remove an address the node should leave, such as a gateway that is down or one replaced at a new address, and add the addresses of gateways created at new addresses.',
    step3: 'Switch the node to the new key',
    confirmSwitch: 'Switch the node to the new key and the addresses of step 2? The page checks first that every one of them takes the new key.',
    //shown in place of "Add gateway" while the list is frozen
    frozenList: 'While the key change is open, add or remove gateways under its step 2.',
    //shown once the node has switched to the new key
    switched: 'The node uses the new gateway key. Gateways removed in step 2 are no longer used and can be stopped.',
    listFull: 'The list holds 10 addresses, the most a node takes.'
}

/**
 * What the gateway list shows of the key change. A key change is made on the main gateway page only, never in the
 * first setup. Each of its scripts makes a gateway that takes requests signed with key 2 only, so a node too old for
 * such a gateway gets no key change, as it gets no "Add gateway", and while the node's version is not known no change
 * is started. A change that is open stays while the version is not known, so that a reload in the middle of a change
 * does not lose it. No change starts while the list is being written (an add check, a removal, the save of a switch);
 * a change that is open stays, and does not switch the node until the write ends. Nothing of the node's current
 * challenge is needed, so a challenge the page does not sign gets the change as well. An empty list has nothing to
 * re-create: with a challenge the page does not sign it gets a new challenge in one save
 * @param {{mainPage: boolean, gateways: string[], offer: ('offered'|'waiting'|'tooOld'), checking: boolean,
 * open: boolean, refused: boolean}} state - mainPage: the page that can switch the node to another challenge; offer:
 * what gatewayOffer gives for the node's version; open: a change was started; refused: the node's challenge is in a
 * form the page does not sign
 * @return {'link'|'change'|'newChallenge'|null} the link that starts a change, the change that was started, the link
 * that saves an empty list with a new challenge, or nothing
 */
export function showKeyChange({mainPage, gateways, offer, checking, open, refused}) {
    if (!mainPage || !Array.isArray(gateways) || offer === 'tooOld')
        return null
    if (!gateways.length)
        return refused && offer === 'offered' && !checking ? 'newChallenge' : null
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
 * Why the node is not switched to the new key, from a check of the list the switch saves, made with the keys of the
 * next challenge. Every gateway of the list has to take the new key: one that does not is created again with the
 * script of step 1 or removed under step 2
 * @param {string[]} gateways - the list the switch saves
 * @param {Object<string, string>|null} [statuses] - the text validateGateways gives for each gateway, from a check made
 * at the switch
 * @return {string|null} the reason the node is not switched; null when it may be
 */
export function describeSwitchRefusal(gateways, statuses) {
    const statusOf = gateway => statuses?.[gateway]
    const failing = gateways.filter(gateway => {
        const status = statusOf(gateway)
        return typeof status === 'string' && status !== 'healthy' && !status.startsWith('unknown')
    })
    if (failing.length)
        return `The node was not switched: these gateways do not take the new key. Create them again with the script of step 1, or remove them under step 2: ${failing.join(', ')}`
    if (gateways.some(gateway => statusOf(gateway) !== 'healthy')) {
        //the orchestrator numbers the urls in the order they were sent, which is the order of this list
        for (const gateway of gateways) {
            const reason = /^unknown \((.+)\)$/s.exec(statusOf(gateway) || '')?.[1]
            if (reason)
                return `The node was not switched: the gateways could not be checked with the new key. The orchestrator answered: ${
                    reason.replace(/urls\[(\d+)]/g, (text, index) => gateways[Number(index)] ?? text)}`
        }
        return 'The node was not switched: the gateways could not be checked with the new key. Try again.'
    }
    return null
}

/**
 * The check at the switch: the list the switch saves is checked fresh with the keys of the next challenge, never the
 * current ones, because the node uses the next ones from the switch on
 * @param {{check: function, gateways: string[], nextKeys: {validationKey: string, signingKey: string}, shown: boolean,
 * known: boolean, nodeValue: (boolean|undefined)}} params - check: a check of gateways with keys (checkGatewaysForSwitch); the
 * rest as for flagForCheckedList
 * @return {Promise<{refusal: string}|{signedOnly: (boolean|undefined)}>} the reason the node is not switched, or the
 * flag the switch saves
 */
export async function checkSwitch({check, gateways, nextKeys, shown, known, nodeValue}) {
    const {statuses, kinds} = await runCheck(check, gateways, nextKeys, {fresh: true})
    const refusal = describeSwitchRefusal(gateways, statuses)
    if (refusal)
        return {refusal}
    return {signedOnly: flagForCheckedList({gateways, kinds, shown, known, nodeValue})}
}

/**
 * Whether the gateway list is frozen: while a key change is shown, no gateway is added or removed outside its step 2.
 * This holds from the moment the change opens, also when it is picked up again after a reload, until it is cancelled or
 * the switch has been saved and the list loaded again. A list saved in the moment around the switch would carry the old
 * challenge and switch the node back, and a gateway added during the change would get the script of the current key
 * @param {{mainPage: boolean, gateways: string[], offer: ('offered'|'waiting'|'tooOld'), checking: boolean,
 * open: boolean, refused: boolean}} state - as for showKeyChange
 * @return {boolean}
 */
export function isListFrozen(state) {
    return showKeyChange(state) === 'change'
}

/**
 * The keys the step-1 script gives a gateway: the new key 2 only. Each gateway holds one key. Key 1 and the current key
 * never go in
 * @param {{signingKey: string}|null|false} nextKeys - the keys of the next challenge
 * @return {string[]|null} null until the new key 2 is at hand
 */
export function changeScriptKeys(nextKeys) {
    if (!nextKeys?.signingKey)
        return null
    return [nextKeys.signingKey]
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
export function startKeyChange(storage, challenge, randomBytes) {
    const started = readKeyChange(storage, challenge)
    if (started)
        return started
    const next = makeChallenge(randomBytes)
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

const maxSwitchAddresses = 10

/**
 * The addresses step 2 shows: the ones stored with the change when it was started from this challenge, otherwise the
 * node's list. An entry without a list (one made before the list was kept) starts from the node's list
 * @param {Storage} storage - localStorage
 * @param {string} challenge - the node's current challenge
 * @param {string[]} gateways - the node's list
 * @return {string[]} a copy
 */
export function readSwitchList(storage, challenge, gateways) {
    const change = readEntry(storage)
    if (change?.from === challenge && change.urls)
        return [...change.urls]
    return [...gateways]
}

/**
 * Keeps the addresses of step 2 with the change, so a reload does not lose an edit. Nothing is written for another
 * challenge or when no change is stored
 * @param {Storage} storage - localStorage
 * @param {string} challenge - the node's current challenge
 * @param {string[]} urls - the addresses of step 2
 */
export function saveSwitchList(storage, challenge, urls) {
    const change = readEntry(storage)
    if (change?.from !== challenge)
        return
    storage.setItem(keyChangeStorageKey, JSON.stringify({from: change.from, next: change.next, urls: [...urls]}))
}

/**
 * The list of step 2 with an address added
 * @param {string[]} urls - the list as it is; it is not changed
 * @param {string} url - the address to add
 * @return {{list: string[]}|{refusal: string}}
 */
export function switchListWithAddress(urls, url) {
    if (urls.includes(url))
        return {refusal: duplicateGatewayText}
    if (urls.length >= maxSwitchAddresses)
        return {refusal: keyChangeTexts.listFull}
    return {list: [...urls, url]}
}

/**
 * @param {Storage} storage - localStorage
 * @return {{from: string, next: string, urls: (string[]|undefined)}|null} null when there is no entry; an unreadable one, or one whose next
 * challenge is not in a form the page signs, is forgotten. `from` is only compared, never signed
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
    if (typeof change?.from !== 'string' || !change.from || !isSignableChallenge(change.next)) {
        endKeyChange(storage)
        return null
    }
    const entry = {from: change.from, next: change.next}
    if (Array.isArray(change.urls) && change.urls.length <= maxSwitchAddresses && change.urls.every(url => typeof url === 'string'))
        entry.urls = change.urls
    return entry
}

/**
 * What the page tells the operator of a node whose challenge it does not sign. While a key change is open the list is
 * frozen and its step 2 is the place to change it, so that text comes first
 * @param {{offer: ('offered'|'waiting'|'tooOld'), gateways: string[], frozen: boolean}} state - offer: see
 * gatewayOffer; gateways: the node's gateway list; frozen: see isListFrozen
 * @return {string}
 */
export function describeRefusedAdvice({offer, gateways, frozen}) {
    if (frozen)
        return keyChangeTexts.frozenList
    if (offer === 'tooOld')
        return challengeTexts.updateNodeFirst
    if (offer === 'waiting')
        return waitingForVersionNotice
    return gateways.length ? challengeTexts.keyChangeAdvice : challengeTexts.newChallengeAdvice
}
