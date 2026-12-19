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
    describeSwitchRefusal,
    checkSwitch,
    readSwitchList,
    saveSwitchList,
    switchListWithAddress,
    describeRefusedAdvice
} from './key-change.mjs'
import {challengeTexts} from './challenge-form.mjs'
import {waitingForVersionNotice} from './node-version.mjs'
import {flagForCheckedList} from './signed-only-save.mjs'

const keys = {validationKey: 'Y3VycmVudC0x', signingKey: 'Y3VycmVudC0y'}
const nextKeys = {validationKey: 'bmV4dC0x', signingKey: 'bmV4dC0y'}
const offered = {mainPage: true, gateways: ['http://203.0.114.7:8080'], offer: 'offered', checking: false, open: false, refused: false}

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

test('the key change is offered on the main page for a list with a gateway', () => {
    assert.equal(showKeyChange(offered), 'link')
    assert.equal(showKeyChange({...offered, open: true}), 'change')
})

test('the key change is never offered in the first setup, nor for an empty list with a valid challenge', () => {
    assert.equal(showKeyChange({...offered, mainPage: false}), null)
    assert.equal(showKeyChange({...offered, mainPage: false, open: true}), null)
    assert.equal(showKeyChange({...offered, gateways: []}), null)
    assert.equal(showKeyChange({...offered, gateways: undefined}), null)
    assert.equal(showKeyChange({...offered, gateways: [], open: true}), null)
})

test('a refused challenge with gateways gets the key change', () => {
    assert.equal(showKeyChange({...offered, refused: true}), 'link')
    assert.equal(showKeyChange({...offered, refused: true, open: true}), 'change')
})

test('a refused challenge with an empty list gets a new challenge in one save', () => {
    const empty = {...offered, gateways: [], refused: true}
    assert.equal(showKeyChange(empty), 'newChallenge')
    assert.equal(showKeyChange({...empty, offer: 'waiting'}), null)
    assert.equal(showKeyChange({...empty, offer: 'tooOld'}), null)
    assert.equal(showKeyChange({...empty, checking: true}), null)
    assert.equal(showKeyChange({...empty, mainPage: false}), null)
    assert.equal(showKeyChange({...empty, refused: false}), null)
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
    assert.equal(isListFrozen({...offered, open: true, gateways: []}), false)
})

test('the step-1 script holds the new key 2 only', () => {
    const scriptKeys = changeScriptKeys(nextKeys)
    assert.deepEqual(scriptKeys, [nextKeys.signingKey])
    assert.equal(scriptKeys.includes(keys.validationKey), false)
    assert.equal(scriptKeys.includes(keys.signingKey), false)
    assert.equal(scriptKeys.includes(nextKeys.validationKey), false)
})

test('there is no step-1 script until the new key 2 is at hand', () => {
    assert.equal(changeScriptKeys(null), null)
    assert.equal(changeScriptKeys(false), null)
    assert.equal(changeScriptKeys({validationKey: 'bmV4dC0x'}), null)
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

test('a stored change whose next challenge is in another form is forgotten', () => {
    const storage = createStorage()
    storage.setItem(keyChangeStorageKey, JSON.stringify({from: 'x', next: 'plain-next'}))
    assert.equal(readKeyChange(storage, 'x'), null)
    assert.equal(storage.items.size, 0)
})

test('a stored change from the two-key page continues', () => {
    const storage = createStorage()
    const from = '0b8e6a0c-4f1d-4c53-9a54-6a1f3f8f2d11'
    const next = Buffer.alloc(32, 5).toString('base64')
    storage.setItem(keyChangeStorageKey, JSON.stringify({from, next}))
    assert.equal(readKeyChange(storage, from), next)
    assert.equal(storage.items.size, 1)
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
    assert.equal(keyChangeTexts.intro, 'A new challenge changes both keys of the node. Each gateway holds one key: create every gateway with the script below, then switch the node. A gateway re-created at its address refuses the node\'s requests from its re-creation until the switch, so switch soon after the last one. Gateways created at new addresses avoid that: list their addresses under step 2 in place of the old ones, and the switch moves the node to them in one save. An outdated gateway (below 1.2.0) is replaced the same way.')
    assert.equal(keyChangeTexts.step1, 'Create the gateways with the new key')
    assert.equal(keyChangeTexts.step2, 'Choose the addresses the node switches to')
    assert.equal(keyChangeTexts.addressesNote, 'The node is switched to the addresses below, and every one of them must take the new key. Remove an address the node should leave, such as a gateway that is down or one replaced at a new address, and add the addresses of gateways created at new addresses.')
    assert.equal(keyChangeTexts.step3, 'Switch the node to the new key')
    assert.equal(keyChangeTexts.confirmSwitch, 'Switch the node to the new key and the addresses of step 2? The page checks first that every one of them takes the new key.')
    assert.equal(keyChangeTexts.frozenList, 'While the key change is open, add or remove gateways under its step 2.')
    assert.equal(keyChangeTexts.switched, 'The node uses the new gateway key. Gateways removed in step 2 are no longer used and can be stopped.')
    assert.equal(keyChangeTexts.listFull, 'The list holds 10 addresses, the most a node takes.')
    for (const text of Object.values(keyChangeTexts)) {
        assert.doesNotMatch(text, /without downtime/)
        assert.doesNotMatch(text, /once more/)
    }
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
const outdatedStatus = 'outdated (Gateway runs 1.0.7; 1.2.0 or later is needed. Create it again with the current script of the admin dashboard)'

const refusalOf = names => `The node was not switched: these gateways do not take the new key. Create them again with the script of step 1, or remove them under step 2: ${names.join(', ')}`
const unchecked = 'The node was not switched: the gateways could not be checked with the new key. Try again.'

test('the node is switched when every gateway is healthy', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy', [gatewayB]: 'healthy'}), null)
})

test('a gateway that does not take the new key is named, whatever its status says', () => {
    for (const status of [outdatedStatus, 'unreachable (Gateway refused both keys)', 'alive (Gateway did not proxy the upstream request)'])
        assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy', [gatewayB]: status}), refusalOf([gatewayB]), status)
    //every such gateway is named, in list order
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: outdatedStatus, [gatewayB]: 'outdated'}), refusalOf([gatewayA, gatewayB]))
})

test('a gateway that is down is named, with the advice to remove it under step 2', () => {
    const refusal = describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy', [gatewayB]: 'unreachable (Gateway request timed out)'})
    assert.equal(refusal, refusalOf([gatewayB]))
    assert.match(refusal, /remove them under step 2/)
})

test('a list that could not be checked with the new key refuses the switch', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {
        [gatewayA]: 'unknown (validation request failed)',
        [gatewayB]: 'unknown (validation request failed)'
    }), unchecked.replace('Try again.', 'The orchestrator answered: validation request failed'))
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: 'healthy'}), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], undefined), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], null), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], {[gatewayA]: undefined}), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], {[gatewayA]: null}), unchecked)
})

test('a named gateway wins over an unchecked one', () => {
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], {[gatewayA]: outdatedStatus}), refusalOf([gatewayA]))
})

test('checkSwitch checks with the keys of the next challenge, once, fresh', async () => {
    const calls = []
    const check = (...args) => {
        calls.push(args)
        return Promise.resolve({statuses: {[gatewayA]: 'unreachable (Gateway refused both keys)'}, kinds: {[gatewayA]: null}, failed: false})
    }
    const result = await checkSwitch({check, gateways: [gatewayA], nextKeys, shown: false, known: true, nodeValue: false})
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], [[gatewayA], nextKeys, {fresh: true}])
    assert.notDeepEqual(calls[0][1], keys)
    assert.deepEqual(result, {refusal: refusalOf([gatewayA])})
    assert.equal('signedOnly' in result, false)
})

test('checkSwitch gives the flag of the checked list when every gateway takes the new key', async () => {
    const kinds = {[gatewayA]: 'new', [gatewayB]: 'new'}
    const check = () => Promise.resolve({statuses: {[gatewayA]: 'healthy', [gatewayB]: 'healthy'}, kinds, failed: false})
    const both = [gatewayA, gatewayB]
    const result = await checkSwitch({check, gateways: both, nextKeys, shown: false, known: true, nodeValue: false})
    assert.deepEqual(result, {signedOnly: flagForCheckedList({gateways: both, kinds, shown: false, known: true, nodeValue: false})})
    assert.equal(result.signedOnly, true)
    //a node that does not report the flag gets none
    const unknown = await checkSwitch({check, gateways: both, nextKeys, shown: false, known: false, nodeValue: undefined})
    assert.deepEqual(unknown, {signedOnly: undefined})
})

function memoryStorage() {
    const map = new Map()
    return {
        getItem: key => map.has(key) ? map.get(key) : null,
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: key => map.delete(key)
    }
}

const listA = 'http://203.0.114.1:8080'
const listB = 'http://203.0.114.2:8080'
const listC = 'http://203.0.114.3:8080'

test('the step-2 list starts as the node\'s list and survives a reload', () => {
    const storage = memoryStorage()
    const nodeList = [listA, listB]
    const next = startKeyChange(storage, 'from-challenge', size => new Uint8Array(size).fill(7))
    assert.deepEqual(readSwitchList(storage, 'from-challenge', nodeList), nodeList)
    assert.notEqual(readSwitchList(storage, 'from-challenge', nodeList), nodeList)
    saveSwitchList(storage, 'from-challenge', [listB, listC])
    assert.deepEqual(readSwitchList(storage, 'from-challenge', nodeList), [listB, listC])
    assert.equal(readKeyChange(storage, 'from-challenge'), next)
    //another challenge
    assert.deepEqual(readSwitchList(storage, 'other', nodeList), nodeList)
    //an rc5 entry without a list
    storage.setItem(keyChangeStorageKey, JSON.stringify({from: 'from-challenge', next}))
    assert.deepEqual(readSwitchList(storage, 'from-challenge', nodeList), nodeList)
})

test('a stored list that is not an array of at most 10 strings is dropped, and the change is kept', () => {
    const next = startKeyChange(memoryStorage(), 'x', size => new Uint8Array(size).fill(3))
    const eleven = Array.from({length: 11}, (_, i) => `http://203.0.114.${i + 1}:8080`)
    for (const urls of ['x', [1], eleven]) {
        const storage = memoryStorage()
        storage.setItem(keyChangeStorageKey, JSON.stringify({from: 'from-challenge', next, urls}))
        assert.deepEqual(readSwitchList(storage, 'from-challenge', [listA]), [listA])
        assert.equal(readKeyChange(storage, 'from-challenge'), next)
    }
})

test('saveSwitchList writes nothing for an entry of another challenge, or when there is no entry', () => {
    const storage = memoryStorage()
    saveSwitchList(storage, 'from-challenge', [listA])
    assert.equal(storage.getItem(keyChangeStorageKey), null)
    startKeyChange(storage, 'from-challenge', size => new Uint8Array(size).fill(5))
    const before = storage.getItem(keyChangeStorageKey)
    saveSwitchList(storage, 'other', [listA])
    assert.equal(storage.getItem(keyChangeStorageKey), before)
})

test('switchListWithAddress adds, refuses a duplicate and a full list, and keeps the input', () => {
    const urls = [listA, listB]
    assert.deepEqual(switchListWithAddress(urls, listC), {list: [listA, listB, listC]})
    assert.deepEqual(urls, [listA, listB])
    assert.deepEqual(switchListWithAddress(urls, listA), {refusal: 'Gateway with the same address has been already registered'})
    const ten = Array.from({length: 10}, (_, i) => `http://203.0.114.${i + 1}:8080`)
    assert.deepEqual(switchListWithAddress(ten, 'http://203.0.114.99:8080'), {refusal: keyChangeTexts.listFull})
})

test('an unchecked list names the orchestrator\'s reason, with urls[i] replaced by the address', () => {
    const reason = 'Bad request. urls[1] must not point at a private address'
    const statuses = {[gatewayA]: `unknown (${reason})`, [gatewayB]: `unknown (${reason})`}
    assert.equal(describeSwitchRefusal([gatewayA, gatewayB], statuses),
        `The node was not switched: the gateways could not be checked with the new key. The orchestrator answered: Bad request. ${gatewayB} must not point at a private address`)
    const outOfRange = {[gatewayA]: 'unknown (urls[5] is bad)'}
    assert.equal(describeSwitchRefusal([gatewayA], outOfRange),
        'The node was not switched: the gateways could not be checked with the new key. The orchestrator answered: urls[5] is bad')
    assert.equal(describeSwitchRefusal([gatewayA], {[gatewayA]: 'unknown ()'}), unchecked)
    assert.equal(describeSwitchRefusal([gatewayA], {}), unchecked)
})

test('describeRefusedAdvice: an open key change gives the frozen-list text', () => {
    assert.equal(describeRefusedAdvice({offer: 'offered', gateways: ['https://a.example'], frozen: true}), keyChangeTexts.frozenList)
})

test('describeRefusedAdvice: a node too old is told to update first', () => {
    assert.equal(describeRefusedAdvice({offer: 'tooOld', gateways: ['https://a.example'], frozen: false}), challengeTexts.updateNodeFirst)
})

test('describeRefusedAdvice: a node whose version is not known yet waits', () => {
    assert.equal(describeRefusedAdvice({offer: 'waiting', gateways: [], frozen: false}), waitingForVersionNotice)
})

test('describeRefusedAdvice: a list with a gateway gets the key change advice', () => {
    assert.equal(describeRefusedAdvice({offer: 'offered', gateways: ['https://a.example'], frozen: false}), challengeTexts.keyChangeAdvice)
})

test('describeRefusedAdvice: an empty list gets the new challenge advice', () => {
    assert.equal(describeRefusedAdvice({offer: 'offered', gateways: [], frozen: false}), challengeTexts.newChallengeAdvice)
})
