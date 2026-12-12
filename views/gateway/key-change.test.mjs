import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
    showKeyChange,
    isListFrozen,
    changeScriptKeys,
    readKeyChange,
    startKeyChange,
    endKeyChange,
    keyChangeStorageKey,
    keyChangeTexts,
    readFailedSwitch,
    describeSwitchRefusal
} from './key-change.mjs'

const keys = {validationKey: 'Y3VycmVudC0x', signingKey: 'Y3VycmVudC0y'}
const nextKeys = {validationKey: 'bmV4dC0x', signingKey: 'bmV4dC0y'}
const offered = {mainPage: true, gateways: ['http://203.0.114.7:8080'], keys, offer: 'offered', checking: false, open: false}

function createStorage() {
    const items = new Map()
    return {
        items,
        getItem: key => (items.has(key) ? items.get(key) : null),
        setItem: (key, value) => items.set(key, String(value)),
        removeItem: key => items.delete(key)
    }
}

const random = size => Uint8Array.from({length: size}, (_, i) => i + 1)

test('the key change is offered on the main page for a list with a gateway, with the keys at hand', () => {
    assert.equal(showKeyChange(offered), 'link')
    assert.equal(showKeyChange({...offered, open: true}), 'change')
})

test('the key change is never offered in the first setup, nor for an empty list', () => {
    assert.equal(showKeyChange({...offered, mainPage: false}), null)
    assert.equal(showKeyChange({...offered, mainPage: false, open: true}), null)
    assert.equal(showKeyChange({...offered, gateways: []}), null)
    assert.equal(showKeyChange({...offered, gateways: undefined}), null)
    assert.equal(showKeyChange({...offered, gateways: [], open: true}), null)
})

test('the key change waits for the keys: not while the wallet is making them, not after it refused', () => {
    assert.equal(showKeyChange({...offered, keys: null}), null)
    assert.equal(showKeyChange({...offered, keys: false}), null)
    assert.equal(showKeyChange({...offered, keys: null, open: true}), null)
})

test('a node too old for a key-2 gateway gets no key change, also when one was started', () => {
    assert.equal(showKeyChange({...offered, offer: 'tooOld'}), null)
    assert.equal(showKeyChange({...offered, offer: 'tooOld', open: true}), null)
})

test('while the node\'s version is not known no key change is offered; one that is open stays open and usable', () => {
    assert.equal(showKeyChange({...offered, offer: 'waiting'}), null)
    assert.equal(showKeyChange({...offered, offer: 'waiting', open: true}), 'change')
    assert.equal(isListFrozen({...offered, offer: 'waiting', open: true}), true)
    assert.equal(isListFrozen({...offered, offer: 'waiting'}), false)
})

test('no key change starts while an add check runs; one that is open stays', () => {
    assert.equal(showKeyChange({...offered, checking: true}), null)
    assert.equal(showKeyChange({...offered, checking: true, open: true}), 'change')
})

test('the list is frozen while a key change is open: no gateway is added or removed', () => {
    assert.equal(isListFrozen({...offered, open: true}), true)
    assert.equal(isListFrozen({...offered, open: true, checking: true}), true)
})

test('the list is not frozen while no key change is open', () => {
    assert.equal(isListFrozen(offered), false)
    assert.equal(isListFrozen({...offered, checking: true}), false)
})

test('a started change that the page does not show does not freeze the list', () => {
    assert.equal(isListFrozen({...offered, open: true, mainPage: false}), false)
    assert.equal(isListFrozen({...offered, open: true, offer: 'tooOld'}), false)
    assert.equal(isListFrozen({...offered, open: true, keys: null}), false)
    assert.equal(isListFrozen({...offered, open: true, keys: false}), false)
    assert.equal(isListFrozen({...offered, open: true, gateways: []}), false)
})

test('the step-1 script holds the new key 2 and the current key 2, in that order, and never key 1', () => {
    const scriptKeys = changeScriptKeys(nextKeys, keys)
    assert.deepEqual(scriptKeys, ['bmV4dC0y', 'Y3VycmVudC0y'])
    assert.equal(scriptKeys.includes(keys.validationKey), false)
    assert.equal(scriptKeys.includes(nextKeys.validationKey), false)
})

test('there is no step-1 script until both keys 2 are at hand', () => {
    assert.equal(changeScriptKeys(null, keys), null)
    assert.equal(changeScriptKeys(false, keys), null)
    assert.equal(changeScriptKeys(nextKeys, null), null)
    assert.equal(changeScriptKeys({validationKey: 'bmV4dC0x'}, keys), null)
})

test('a started change keeps its next challenge, and only challenges are stored', () => {
    const storage = createStorage()
    const next = startKeyChange(storage, 'current-challenge', random)
    assert.equal(next, Buffer.from(random(32)).toString('base64'))
    assert.notEqual(next, 'current-challenge')
    assert.deepEqual([...storage.items.keys()], [keyChangeStorageKey])
    assert.deepEqual(JSON.parse(storage.items.get(keyChangeStorageKey)), {from: 'current-challenge', next})
    //starting again from the same challenge gives the same next challenge: gateways re-created with its key still fit
    assert.equal(startKeyChange(storage, 'current-challenge', () => new Uint8Array(32)), next)
})

test('a change that was started and not finished is picked up again after a reload', () => {
    const storage = createStorage()
    const next = startKeyChange(storage, 'current-challenge', random)
    assert.equal(typeof next, 'string')
    assert.ok(next.length > 0)
    assert.equal(readKeyChange(storage, 'current-challenge'), next)
    assert.equal(readKeyChange(storage, 'current-challenge'), next)
})

test('nothing is picked up when no change was started', () => {
    assert.equal(readKeyChange(createStorage(), 'current-challenge'), null)
    assert.equal(readKeyChange(createStorage(), undefined), null)
})

test('a change started from another challenge is not picked up, and is kept for it', () => {
    const storage = createStorage()
    const next = startKeyChange(storage, 'challenge-of-another-node', random)
    assert.equal(readKeyChange(storage, 'current-challenge'), null)
    assert.equal(readKeyChange(storage, 'challenge-of-another-node'), next)
})

test('a change whose next challenge the node already uses is finished, and is forgotten', () => {
    const storage = createStorage()
    const next = startKeyChange(storage, 'old-challenge', random)
    assert.equal(readKeyChange(storage, next), null)
    assert.equal(storage.items.size, 0)
})

test('an unreadable entry is no change, and is forgotten', () => {
    for (const value of ['not json', 'plain-next-challenge', '{"from":"current-challenge"}', '{"from":"current-challenge","next":""}', 'null']) {
        const storage = createStorage()
        storage.setItem(keyChangeStorageKey, value)
        assert.equal(readKeyChange(storage, 'current-challenge'), null, value)
        assert.equal(storage.items.size, 0, value)
    }
})

test('a finished or cancelled change is forgotten, and the next one gets a new challenge', () => {
    const storage = createStorage()
    const next = startKeyChange(storage, 'current-challenge', random)
    endKeyChange(storage)
    assert.equal(storage.items.size, 0)
    assert.equal(readKeyChange(storage, 'current-challenge'), null)
    assert.notEqual(startKeyChange(storage, 'current-challenge', size => new Uint8Array(size).fill(7)), next)
})

test('a next challenge is 32 random bytes in base64', () => {
    const next = startKeyChange(createStorage(), 'current-challenge')
    assert.equal(Buffer.from(next, 'base64').length, 32)
    assert.notEqual(startKeyChange(createStorage(), 'current-challenge'), next)
})

test('the texts of the key change', () => {
    assert.equal(keyChangeTexts.intro, 'A new challenge changes both keys of the node. Gateways from 1.1.0 on hold two keys at once, so they are changed without downtime. A gateway before 1.1.0 holds one key and cannot follow: replace such gateways with new ones first.')
    assert.equal(keyChangeTexts.step1, 'Re-create every gateway with the new key and the current one')
    assert.equal(keyChangeTexts.step2, 'Switch the node to the new key')
    assert.equal(keyChangeTexts.confirmSwitch, 'Switch the node to the new key? Do this only after every gateway has been re-created with the script above.')
    assert.equal(keyChangeTexts.step3, 'Re-create every gateway once more with the script under "Add gateway", which then holds the new key only.')
    assert.equal(keyChangeTexts.frozenList, 'Finish or cancel the key change to add or remove gateways.')
    assert.equal(keyChangeTexts.switched, 'The node uses the new gateway key. Now re-create every gateway once more with the script under "Add gateway", so that the old key stops working.')
})

test('a failed switch whose save reached the node is a switch: the node uses the next challenge', () => {
    assert.equal(readFailedSwitch('next-challenge', {gateways: [], challenge: 'next-challenge'}), 'switched')
})

test('a failed switch is a failure while the node uses another challenge, or its state could not be read', () => {
    assert.equal(readFailedSwitch('next-challenge', {gateways: [], challenge: 'current-challenge'}), 'failed')
    assert.equal(readFailedSwitch('next-challenge', {gateways: [], challenge: undefined}), 'failed')
    assert.equal(readFailedSwitch('next-challenge', null), 'failed')
    assert.equal(readFailedSwitch('next-challenge', undefined), 'failed')
    //no next challenge is never a switch, whatever the node reports
    assert.equal(readFailedSwitch(undefined, {gateways: [], challenge: undefined}), 'failed')
    assert.equal(readFailedSwitch('', {gateways: [], challenge: ''}), 'failed')
})

const gatewayA = 'http://203.0.114.7:8080'
const gatewayB = 'http://203.0.114.8:8080'
const outdatedStatus = 'outdated (Gateway runs 1.0.7; 1.1.0 or later is needed. Create it again with the current script of the admin dashboard)'

test('the node is switched when the check at the switch finds no outdated gateway', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy', [gatewayB]: 'healthy'}), null)
    //a gateway that is down or does not proxy is checked, and it is not an outdated one
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {
        [gatewayA]: 'healthy',
        [gatewayB]: 'unreachable (Gateway request timed out)'
    }), null)
    assert.equal(describeSwitchRefusal([gatewayA], {[gatewayA]: 'alive (Gateway did not proxy the upstream request)'}), null)
})

test('an outdated gateway in the list refuses the switch: it holds one key and would refuse the node afterwards', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy', [gatewayB]: outdatedStatus}),
        `The node was not switched. An outdated gateway holds one key and would refuse the node after the switch. Replace it first with the script of step 1: ${gatewayB}`)
    //every outdated gateway is named: a node whose gateways are all outdated would lose every one of them
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: outdatedStatus, [gatewayB]: 'outdated'}),
        `The node was not switched. An outdated gateway holds one key and would refuse the node after the switch. Replace it first with the script of step 1: ${gatewayA}, ${gatewayB}`)
})

test('a list that could not be checked refuses the switch: an outdated gateway may be in it', () => {
    const unchecked = 'The node was not switched: its gateways could not be checked, and an outdated gateway would refuse the node after the switch. Try again.'
    //the check failed as a whole
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {
        [gatewayA]: 'unknown (validation request failed)',
        [gatewayB]: 'unknown (validation request failed)'
    }), unchecked)
    //the check gave nothing for a gateway, or nothing at all
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy'}), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], undefined), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], null), unchecked)
})

test('an outdated gateway is named also when another gateway could not be checked', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: outdatedStatus}).endsWith(`step 1: ${gatewayA}`), true)
})
