/**
 * The rules of the signedOnly flag on the gateway page: what the check says about a whole list, what the switch shows,
 * and what a save carries. The check gives each gateway 'new', 'old' or null (cannot tell); a gateway the answer has no
 * entry for cannot be told either
 */

export const signedOnlyTexts = {
    label: 'Every gateway is updated',
    help: 'When on, the node sends its gateways only signed and encrypted data.',
    cannotTell: 'The check could not tell whether every gateway is updated, so this is yours to set.',
    changed: 'The gateways answered differently this time. Nothing was saved; the page shows what the check found.',
    checkFailed: 'The check could not be made. Nothing was saved; try again.'
}

/**
 * What the check says about the whole list
 * @param {string[]} gateways - gateway URLs of the list
 * @param {Object<string, ('new'|'old'|null)>} [kinds] - the check's kind of each gateway
 * @return {'new'|'old'|'unknown'} 'old' when any gateway is old; 'new' when the list is not empty and every gateway is new
 */
export function readListKind(gateways, kinds) {
    const list = Array.isArray(gateways) ? gateways : []
    const of = url => kinds?.[url]
    if (list.some(url => of(url) === 'old'))
        return 'old'
    if (list.length > 0 && list.every(url => of(url) === 'new'))
        return 'new'
    return 'unknown'
}

/**
 * The flag a save carries
 * @param {'new'|'old'|'unknown'} listKind - from readListKind
 * @param {boolean} shown - the value the switch shows
 * @return {boolean}
 */
export function flagForSave(listKind, shown) {
    if (listKind === 'new')
        return true
    if (listKind === 'old')
        return false
    return shown
}

/**
 * What the switch shows
 * @param {{nodeValue: *, gateways: string[], listKind: 'new'|'old'|'unknown', checking: boolean, frozen: boolean, chosen: (boolean|undefined)}} state
 * @return {null|{value: boolean, active: boolean, canSave: boolean}} null when there is no switch: the node does not
 * report the flag (nodeValue is not a boolean) or the list is empty
 */
export function readSwitch({nodeValue, gateways, listKind, checking, frozen, chosen}) {
    if (typeof nodeValue !== 'boolean' || !Array.isArray(gateways) || gateways.length === 0)
        return null
    let value
    let active = false
    if (checking) {
        value = nodeValue
    } else if (listKind === 'new') {
        value = true
    } else if (listKind === 'old') {
        value = false
    } else {
        value = chosen ?? nodeValue
        active = !frozen
    }
    return {value, active, canSave: value !== nodeValue && !frozen && !checking}
}

/**
 * Whether the first result of the check on view is still to come: a result counts only for the list and the keys it was
 * made for (the same objects), and until it exists the switch shows the node's value and cannot be saved
 * @param {{checkedFor: ({gateways: string[], keys: *}|null), gateways: string[], keys: *}} state - checkedFor: the list
 * and keys of the last result of the check on view
 * @return {boolean}
 */
export function isCheckPending({checkedFor, gateways, keys}) {
    return !checkedFor || checkedFor.gateways !== gateways || checkedFor.keys !== keys
}

/**
 * The value a save of the list for another reason carries when the node's flag is off and its check cannot tell: the
 * one the switch shows
 * @param {null|{value: boolean}} switchState - from readSwitch
 * @param {boolean|undefined} nodeValue - the node's flag; undefined for a node that does not report it
 * @return {boolean}
 */
export function shownSwitchValue(switchState, nodeValue) {
    return switchState ? switchState.value : nodeValue === true
}
