import {flagForSave, readListKind} from './signed-only.mjs'

/**
 * Asks the check about a list, fresh or from what the page remembers. A check that fails or gives nothing says nothing
 * about any gateway
 * @param {function} check - checkGateways
 * @param {string[]} gateways
 * @param {{validationKey: string, signingKey: string}} keys
 * @param {{fresh: boolean}} options - fresh: ask the orchestrator about every gateway
 * @return {Promise<{statuses: Object<string, string>, kinds: Object<string, ('new'|'old'|null)>, failed: boolean}>}
 */
export async function runCheck(check, gateways, keys, {fresh}) {
    try {
        const result = await check(gateways, keys, {fresh})
        if (result && typeof result === 'object')
            return {statuses: result.statuses || {}, kinds: result.kinds || {}, failed: result.failed === true}
    } catch (e) {
        console.error(e)
    }
    return {statuses: {}, kinds: {}, failed: true}
}

/**
 * Asks the check, fresh, about a list; see runCheck
 * @param {function} check - checkGateways
 * @param {string[]} gateways
 * @param {{validationKey: string, signingKey: string}} keys
 * @return {Promise<{statuses: Object<string, string>, kinds: Object<string, ('new'|'old'|null)>, failed: boolean}>}
 */
export const runFreshCheck = (check, gateways, keys) => runCheck(check, gateways, keys, {fresh: true})

/**
 * What the "Save" of the switch does: the list is checked fresh, and it is saved with the flag only while the check
 * finds the same kind of list as the page showed
 * @param {{check: function, gateways: string[], keys: {validationKey: string, signingKey: string}, shownKind: ('new'|'old'|'unknown'), value: boolean}} params -
 * check: checkGateways; shownKind: the list kind the switch was drawn from; value: the value the switch shows
 * @return {Promise<{save: boolean, signedOnly: (boolean|undefined), statuses: Object<string, string>, kinds: Object<string, ('new'|'old'|null)>, failed: (boolean|undefined)}>}
 * save is false when the fresh check found another kind (or failed while the page showed a kind it found); the fresh
 * statuses and kinds are then what the page shows. A check that failed while the page showed "cannot tell" still saves
 * the value the operator set
 */
export async function decideSwitchSave({check, gateways, keys, shownKind, value}) {
    const {statuses, kinds, failed} = await runFreshCheck(check, gateways, keys)
    const kind = readListKind(gateways, kinds)
    //a request that failed shows nothing new: the kinds it gives are all null
    if (kind !== shownKind) {
        const refused = {save: false, statuses, kinds}
        if (failed)
            refused.failed = true
        return refused
    }
    return {save: true, signedOnly: flagForSave(kind, value), statuses, kinds}
}

/**
 * The flag a save of a gateway list for another reason carries (a gateway added or removed, the key changed). Such a
 * save never turns off a flag that is on: only the "Save" of the switch does
 * @param {{check: function, gateways: string[], keys: {validationKey: string, signingKey: string}, shown: boolean, known: boolean, nodeValue: (boolean|undefined)}} params -
 * check: checkGateways; gateways: the list about to be saved; shown: the value the switch shows; known: the node's
 * answer had a boolean flag; nodeValue: the node's flag, anything but true counts as off
 * @return {Promise<boolean|undefined>} undefined for a node that does not know the flag; false for an empty list; true
 * for a node whose flag is on, without a check; else the flag that follows a fresh check, the shown value when the
 * check cannot tell or fails. A save is never blocked here
 */
export async function flagForListSave({check, gateways, keys, shown, known, nodeValue}) {
    if (!known || !Array.isArray(gateways) || gateways.length === 0 || nodeValue === true)
        return flagForCheckedList({gateways, kinds: {}, shown, known, nodeValue})
    //without keys no request is made: the list counts as one the check cannot tell
    const {kinds} = keys ? await runFreshCheck(check, gateways, keys) : {kinds: {}}
    return flagForCheckedList({gateways, kinds, shown, known, nodeValue})
}

/**
 * The flag of a save of a list whose check the caller already has (the key switch reads the statuses from it too)
 * @param {{gateways: string[], kinds: Object<string, ('new'|'old'|null)>, shown: boolean, known: boolean, nodeValue: (boolean|undefined)}} params -
 * nodeValue: the node's flag, anything but true counts as off
 * @return {boolean|undefined} undefined for a node that does not know the flag; false for an empty list; true for a
 * node whose flag is on; else the flag that follows the kinds
 */
export function flagForCheckedList({gateways, kinds, shown, known, nodeValue}) {
    if (!known)
        return undefined
    if (!Array.isArray(gateways) || gateways.length === 0)
        return false
    if (nodeValue === true)
        return true
    return flagForSave(readListKind(gateways, kinds), shown)
}
