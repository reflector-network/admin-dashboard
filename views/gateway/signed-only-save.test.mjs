import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decideSwitchSave, flagForCheckedList, flagForListSave, runCheck, runFreshCheck} from './signed-only-save.mjs'

const a = 'http://203.0.114.7:8080'
const b = 'http://203.0.114.8:8080'
const keys = {validationKey: 'k1', signingKey: 'k2'}

function fakeCheck(result) {
    const calls = []
    const check = async (...args) => {
        calls.push(args)
        if (result instanceof Error)
            throw result
        return result
    }
    check.calls = calls
    return check
}

const allNew = {statuses: {[a]: 'healthy', [b]: 'healthy'}, kinds: {[a]: 'new', [b]: 'new'}}
const oneOld = {statuses: {[a]: 'healthy', [b]: 'outdated'}, kinds: {[a]: 'new', [b]: 'old'}}
const noTell = {statuses: {[a]: 'healthy', [b]: 'unreachable'}, kinds: {[a]: 'new', [b]: null}}

test('the switch save checks the list fresh', async () => {
    const check = fakeCheck(allNew)
    await decideSwitchSave({check, gateways: [a, b], keys, shownKind: 'new', value: false})
    assert.deepEqual(check.calls, [[[a, b], keys, {fresh: true}]])
})

test('the switch save with the same kind saves the flag of the kind', async () => {
    assert.deepEqual(await decideSwitchSave({check: fakeCheck(allNew), gateways: [a, b], keys, shownKind: 'new', value: false}),
        {save: true, signedOnly: true, ...allNew})
    assert.deepEqual(await decideSwitchSave({check: fakeCheck(oneOld), gateways: [a, b], keys, shownKind: 'old', value: true}),
        {save: true, signedOnly: false, ...oneOld})
    //cannot tell: the value the operator set
    assert.equal((await decideSwitchSave({check: fakeCheck(noTell), gateways: [a, b], keys, shownKind: 'unknown', value: true})).signedOnly, true)
    assert.equal((await decideSwitchSave({check: fakeCheck(noTell), gateways: [a, b], keys, shownKind: 'unknown', value: false})).signedOnly, false)
})

test('the switch save with another kind saves nothing and returns the fresh result', async () => {
    const result = await decideSwitchSave({check: fakeCheck(oneOld), gateways: [a, b], keys, shownKind: 'new', value: true})
    assert.deepEqual(result, {save: false, ...oneOld})
    assert.equal('signedOnly' in result, false)
    assert.equal((await decideSwitchSave({check: fakeCheck(allNew), gateways: [a, b], keys, shownKind: 'unknown', value: false})).save, false)
})

test('a list save carries no flag for a node that does not know it, and makes no check', async () => {
    const check = fakeCheck(allNew)
    assert.equal(await flagForListSave({check, gateways: [a, b], keys, shown: false, known: false}), undefined)
    assert.equal(check.calls.length, 0)
})

test('a list save that leaves the list empty carries false, and makes no check', async () => {
    const check = fakeCheck(allNew)
    assert.equal(await flagForListSave({check, gateways: [], keys, shown: true, known: true, nodeValue: false}), false)
    assert.equal(check.calls.length, 0)
})

test('a list save of a node whose flag is off follows a fresh check of the list', async () => {
    const check = fakeCheck(allNew)
    assert.equal(await flagForListSave({check, gateways: [a, b], keys, shown: false, known: true, nodeValue: false}), true)
    assert.deepEqual(check.calls, [[[a, b], keys, {fresh: true}]])
    assert.equal(await flagForListSave({check: fakeCheck(oneOld), gateways: [a, b], keys, shown: true, known: true, nodeValue: false}), false)
    assert.equal(await flagForListSave({check: fakeCheck(noTell), gateways: [a, b], keys, shown: true, known: true, nodeValue: false}), true)
    assert.equal(await flagForListSave({check: fakeCheck(noTell), gateways: [a, b], keys, shown: false, known: true, nodeValue: false}), false)
})

test('a check that fails counts as cannot tell: the save of a node whose flag is off carries the shown value', async t => {
    const logged = t.mock.method(console, 'error', () => {})
    const failing = fakeCheck(new Error('orchestrator down'))
    assert.equal(await flagForListSave({check: failing, gateways: [a], keys, shown: true, known: true, nodeValue: false}), true)
    assert.equal(await flagForListSave({check: failing, gateways: [a], keys, shown: false, known: true, nodeValue: false}), false)
    //a check without an answer counts the same
    assert.equal(await flagForListSave({check: fakeCheck(undefined), gateways: [a], keys, shown: true, known: true, nodeValue: false}), true)
    assert.equal(logged.mock.callCount(), 2)
})

test('a switch save whose check fails: the shown value is saved only when the operator set it, else nothing', async t => {
    const logged = t.mock.method(console, 'error', () => {})
    const failing = fakeCheck(new Error('orchestrator down'))
    assert.deepEqual(await decideSwitchSave({check: failing, gateways: [a], keys, shownKind: 'unknown', value: true}),
        {save: true, signedOnly: true, statuses: {}, kinds: {}})
    //true is never saved by itself without a check that found the list new
    assert.deepEqual(await decideSwitchSave({check: failing, gateways: [a], keys, shownKind: 'new', value: true}),
        {save: false, failed: true, statuses: {}, kinds: {}})
    assert.equal(logged.mock.callCount(), 2)
    //a check that found another kind is not a failed check
    assert.equal('failed' in await decideSwitchSave({check: fakeCheck(oneOld), gateways: [a, b], keys, shownKind: 'new', value: true}), false)
})

test('the flag of a list whose check is at hand follows the same rules as a list save', () => {
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: allNew.kinds, shown: false, known: true, nodeValue: false}), true)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: oneOld.kinds, shown: true, known: true, nodeValue: false}), false)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: noTell.kinds, shown: true, known: true, nodeValue: false}), true)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: allNew.kinds, shown: false, known: false}), undefined)
    assert.equal(flagForCheckedList({gateways: [], kinds: {}, shown: true, known: true, nodeValue: false}), false)
})

test('runFreshCheck gives the statuses and kinds, or empty ones with failed when the check fails', async t => {
    const logged = t.mock.method(console, 'error', () => {})
    const ok = await runFreshCheck(fakeCheck(oneOld), [a, b], keys)
    assert.deepEqual(ok, {...oneOld, failed: false})
    assert.deepEqual(await runFreshCheck(fakeCheck(new Error('x')), [a], keys), {statuses: {}, kinds: {}, failed: true})
    assert.equal(logged.mock.callCount(), 1)
})

test('runCheck asks for a fresh check or the remembered one, as told', async () => {
    const fresh = fakeCheck(allNew)
    await runCheck(fresh, [a], keys, {fresh: true})
    assert.deepEqual(fresh.calls, [[[a], keys, {fresh: true}]])
    const remembered = fakeCheck(allNew)
    assert.deepEqual(await runCheck(remembered, [a], keys, {fresh: false}), {...allNew, failed: false})
    assert.deepEqual(remembered.calls, [[[a], keys, {fresh: false}]])
})

test('a list save of a node whose flag is off, without keys, makes no request and counts as cannot tell', async () => {
    for (const noKeys of [null, false, undefined]) {
        const check = fakeCheck(allNew)
        assert.equal(await flagForListSave({check, gateways: [a, b], keys: noKeys, shown: true, known: true, nodeValue: false}), true)
        assert.equal(await flagForListSave({check, gateways: [a, b], keys: noKeys, shown: false, known: true, nodeValue: false}), false)
        assert.equal(check.calls.length, 0)
    }
})

//a request to the orchestrator that failed reaches the page as checkGateways returns it: resolved, with failed set
const requestFailed = {statuses: {[a]: 'unknown (boom)', [b]: 'unknown (boom)'}, kinds: {[a]: null, [b]: null}, failed: true}

test('runCheck carries the failed flag of a check that resolved with it', async () => {
    assert.deepEqual(await runCheck(fakeCheck(requestFailed), [a, b], keys, {fresh: true}), requestFailed)
})

test('a switch save whose request failed saves nothing for a shown kind, and says the check failed', async () => {
    assert.deepEqual(await decideSwitchSave({check: fakeCheck(requestFailed), gateways: [a, b], keys, shownKind: 'new', value: true}),
        {save: false, failed: true, statuses: requestFailed.statuses, kinds: requestFailed.kinds})
    assert.deepEqual(await decideSwitchSave({check: fakeCheck(requestFailed), gateways: [a, b], keys, shownKind: 'old', value: false}),
        {save: false, failed: true, statuses: requestFailed.statuses, kinds: requestFailed.kinds})
})

test('a switch save whose request failed saves the operator value when the page showed cannot tell', async () => {
    const result = await decideSwitchSave({check: fakeCheck(requestFailed), gateways: [a, b], keys, shownKind: 'unknown', value: true})
    assert.equal(result.save, true)
    assert.equal(result.signedOnly, true)
})

test('a list save of a node whose flag is off, whose request failed, carries the shown value', async () => {
    assert.equal(await flagForListSave({check: fakeCheck(requestFailed), gateways: [a, b], keys, shown: true, known: true, nodeValue: false}), true)
    assert.equal(await flagForListSave({check: fakeCheck(requestFailed), gateways: [a, b], keys, shown: false, known: true, nodeValue: false}), false)
})

test('a list save of a node whose flag is on carries true and makes no check', async () => {
    for (const [result, shown] of [[allNew, false], [oneOld, true], [oneOld, false], [noTell, false], [requestFailed, false]]) {
        const check = fakeCheck(result)
        assert.equal(await flagForListSave({check, gateways: [a, b], keys, shown, known: true, nodeValue: true}), true)
        assert.equal(check.calls.length, 0)
    }
})

test('a list save of a node whose flag is on and whose list ends empty carries false', async () => {
    const check = fakeCheck(allNew)
    assert.equal(await flagForListSave({check, gateways: [], keys, shown: true, known: true, nodeValue: true}), false)
    assert.equal(check.calls.length, 0)
})

test('a list save of a node whose flag is off checks the list fresh once and follows it', async () => {
    const check = fakeCheck(oneOld)
    assert.equal(await flagForListSave({check, gateways: [a, b], keys, shown: true, known: true, nodeValue: false}), false)
    assert.deepEqual(check.calls, [[[a, b], keys, {fresh: true}]])
})

test('the flag of a checked list keeps a flag that is on, whatever the check found', () => {
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: oneOld.kinds, shown: false, known: true, nodeValue: true}), true)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: noTell.kinds, shown: false, known: true, nodeValue: true}), true)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: allNew.kinds, shown: false, known: true, nodeValue: true}), true)
    assert.equal(flagForCheckedList({gateways: [], kinds: {}, shown: true, known: true, nodeValue: true}), false)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: allNew.kinds, shown: true, known: false, nodeValue: true}), undefined)
})

test('the flag of a checked list of a node whose flag is off follows the check', () => {
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: oneOld.kinds, shown: true, known: true, nodeValue: false}), false)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: noTell.kinds, shown: false, known: true, nodeValue: false}), false)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: noTell.kinds, shown: true, known: true, nodeValue: false}), true)
    assert.equal(flagForCheckedList({gateways: [a, b], kinds: allNew.kinds, shown: false, known: true, nodeValue: false}), true)
})
