import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readListKind, flagForSave, readSwitch, signedOnlyTexts, isCheckPending, shownSwitchValue} from './signed-only.mjs'

const a = 'http://203.0.114.7:8080'
const b = 'http://203.0.114.8:8080'

test('the texts of the switch', () => {
    assert.deepEqual(signedOnlyTexts, {
        label: 'Every gateway is updated',
        help: 'When on, the node sends its gateways only signed and encrypted data.',
        cannotTell: 'The check could not tell whether every gateway is updated, so this is yours to set.',
        changed: 'The gateways answered differently this time. Nothing was saved; the page shows what the check found.',
        checkFailed: 'The check could not be made. Nothing was saved; try again.'
    })
})

test('a list is new only when it is not empty and every gateway is new', () => {
    assert.equal(readListKind([a, b], {[a]: 'new', [b]: 'new'}), 'new')
    assert.equal(readListKind([], {}), 'unknown')
})

test('one old gateway makes the list old, also next to one that cannot be told', () => {
    assert.equal(readListKind([a, b], {[a]: 'new', [b]: 'old'}), 'old')
    assert.equal(readListKind([a, b], {[a]: null, [b]: 'old'}), 'old')
})

test('a gateway the check could not tell makes the list unknown', () => {
    assert.equal(readListKind([a, b], {[a]: 'new', [b]: null}), 'unknown')
})

test('a gateway with no entry in the answer cannot be told', () => {
    assert.equal(readListKind([a, b], {[a]: 'new'}), 'unknown')
    assert.equal(readListKind([a], undefined), 'unknown')
})

test('a save carries true for a new list, false for an old one and the shown value when it cannot tell', () => {
    assert.equal(flagForSave('new', false), true)
    assert.equal(flagForSave('old', true), false)
    assert.equal(flagForSave('unknown', true), true)
    assert.equal(flagForSave('unknown', false), false)
})

const base = {nodeValue: false, gateways: [a], listKind: 'unknown', checking: false, frozen: false, chosen: undefined}

test('switch table: the check is still running, the switch is inactive and shows the node value', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: true, checking: true, listKind: 'old', chosen: false}),
        {value: true, active: false, canSave: false})
})

test('switch table: same as the node value, inactive and nothing to save', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: true, listKind: 'new'}), {value: true, active: false, canSave: false})
    assert.deepEqual(readSwitch({...base, nodeValue: false, listKind: 'old'}), {value: false, active: false, canSave: false})
})

test('switch table: every gateway is new and the node value is off, moved to on and can be saved', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: false, listKind: 'new'}), {value: true, active: false, canSave: true})
})

test('switch table: a gateway is old and the node value is on, moved to off and can be saved', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: true, listKind: 'old'}), {value: false, active: false, canSave: true})
})

test('switch table: cannot tell, active and shows the node value', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: true}), {value: true, active: true, canSave: false})
    assert.deepEqual(readSwitch({...base, nodeValue: false}), {value: false, active: true, canSave: false})
})

test('cannot tell with a choice shows the choice and can be saved', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: false, chosen: true}), {value: true, active: true, canSave: true})
    assert.deepEqual(readSwitch({...base, nodeValue: true, chosen: false}), {value: false, active: true, canSave: true})
    assert.deepEqual(readSwitch({...base, nodeValue: true, chosen: true}), {value: true, active: true, canSave: false})
})

test('a frozen list is inactive and cannot be saved', () => {
    assert.deepEqual(readSwitch({...base, nodeValue: false, chosen: true, frozen: true}), {value: true, active: false, canSave: false})
    assert.deepEqual(readSwitch({...base, nodeValue: false, listKind: 'new', frozen: true}), {value: true, active: false, canSave: false})
})

test('no switch for an empty list or for a node that does not report the flag', () => {
    assert.equal(readSwitch({...base, gateways: []}), null)
    assert.equal(readSwitch({...base, nodeValue: undefined}), null)
    assert.equal(readSwitch({...base, nodeValue: null}), null)
    assert.equal(readSwitch({...base, nodeValue: 'yes'}), null)
})

test('the first check is pending until its result belongs to the list and the keys that are shown', () => {
    const list = [a]
    const keys = {validationKey: 'k1', signingKey: 'k2'}
    //no result yet
    assert.equal(isCheckPending({checkedFor: null, gateways: list, keys}), true)
    //a result for another list, also one with the same content
    assert.equal(isCheckPending({checkedFor: {gateways: [a], keys}, gateways: list, keys}), true)
    //a result for other keys
    assert.equal(isCheckPending({checkedFor: {gateways: list, keys: {...keys}}, gateways: list, keys}), true)
    //a result for the shown list and keys
    assert.equal(isCheckPending({checkedFor: {gateways: list, keys}, gateways: list, keys}), false)
})

test('the value every save carries is the one the switch shows, or the node value when there is no switch', () => {
    //the node's value while the check runs
    assert.equal(shownSwitchValue(readSwitch({nodeValue: true, gateways: [a], listKind: 'unknown', checking: true, frozen: false, chosen: undefined}), true), true)
    //the check's value
    assert.equal(shownSwitchValue(readSwitch({nodeValue: false, gateways: [a], listKind: 'new', checking: false, frozen: false, chosen: undefined}), false), true)
    assert.equal(shownSwitchValue(readSwitch({nodeValue: true, gateways: [a], listKind: 'old', checking: false, frozen: false, chosen: undefined}), true), false)
    //the operator's choice
    assert.equal(shownSwitchValue(readSwitch({nodeValue: false, gateways: [a], listKind: 'unknown', checking: false, frozen: false, chosen: true}), false), true)
    //no switch: the node's value, false for a node without the flag
    assert.equal(shownSwitchValue(null, true), true)
    assert.equal(shownSwitchValue(null, false), false)
    assert.equal(shownSwitchValue(null, undefined), false)
})
