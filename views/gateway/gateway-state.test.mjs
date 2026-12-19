import {test} from 'node:test'
import assert from 'node:assert/strict'
import {challengeTexts} from './challenge-form.mjs'
import {readGatewaysState, readGatewaysFailure, describeUnusable, maySaveList, changedElsewhereNotice, gatewaysBody} from './gateway-state.mjs'

test('the flag is read only when the node answers with a boolean', () => {
    assert.equal(readGatewaysState({urls: [], challenge: 'c', signedOnly: true}).signedOnly, true)
    assert.equal(readGatewaysState({urls: [], challenge: 'c', signedOnly: false}).signedOnly, false)
    assert.equal(readGatewaysState({urls: [], challenge: 'c'}).signedOnly, undefined)
    assert.equal(readGatewaysState({urls: [], challenge: 'c', signedOnly: 'yes'}).signedOnly, undefined)
})

test('a save body carries the flag only when it is a boolean', () => {
    assert.deepEqual(gatewaysBody({challenge: 'c', urls: [], signedOnly: true}), {challenge: 'c', urls: [], signedOnly: true})
    assert.deepEqual(gatewaysBody({challenge: 'c', urls: [], signedOnly: false}), {challenge: 'c', urls: [], signedOnly: false})
    for (const signedOnly of [undefined, null, 'yes', 1]) {
        const body = gatewaysBody({challenge: 'c', urls: ['u'], signedOnly})
        assert.deepEqual(body, {challenge: 'c', urls: ['u']})
        assert.equal('signedOnly' in body, false)
    }
    assert.deepEqual(gatewaysBody({challenge: 'c', urls: ['u']}), {challenge: 'c', urls: ['u']})
})

test('a usable list is listed as it is', () => {
    assert.deepEqual(readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: 'c'}), {gateways: ['http://203.0.114.7:8080'], challenge: 'c', unusable: false, noConfig: false, signedOnly: undefined})
})

test('an unreadable gateways.json is flagged, and its placeholder entry is not a gateway', () => {
    assert.deepEqual(readGatewaysState({urls: [''], challenge: 'c', unusable: true}), {gateways: [], challenge: 'c', unusable: true, noConfig: false, signedOnly: undefined})
})

test('no gateways configured is an empty, usable list', () => {
    assert.deepEqual(readGatewaysState({urls: null, challenge: 'c'}), {gateways: [], challenge: 'c', unusable: false, noConfig: false, signedOnly: undefined})
})

test('only a successful answer with neither a challenge nor a gateway means the node has no configuration', () => {
    assert.equal(readGatewaysState({}).noConfig, true)
})

test('a challenge that is not text is a failed load', () => {
    for (const challenge of [{}, 5, null, ''])
        assert.throws(() => readGatewaysState({urls: [], challenge}), {message: challengeTexts.notText})
    assert.throws(() => readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: null}), {message: challengeTexts.notText})
    assert.throws(() => readGatewaysState({urls: ['http://203.0.114.7:8080']}), {message: challengeTexts.notText})
})

test('a failed load carries the server reason and is not a missing configuration', () => {
    assert.deepEqual(readGatewaysFailure(new Error('Node is not connected')), {loadError: 'Node is not connected', noConfig: false})
    assert.deepEqual(readGatewaysFailure(undefined), {loadError: 'Request failed', noConfig: false})
})

test('the unusable warning names the cause the listed entries point to', () => {
    assert.equal(describeUnusable({gateways: ['http://203.0.114.7:8080'], unusable: false}), null)
    assert.equal(describeUnusable({gateways: ['http://203.0.114.7:8080', 'http://203.0.114.8:8080'], unusable: true}),
        'This node cannot use any gateway in its list, so it sends no webhooks and fetches no exchanges prices until the list is fixed. Every configured gateway was refused; replace or remove the refused entries.')
    assert.equal(describeUnusable({gateways: [], unusable: true}),
        'This node cannot use any gateway in its list, so it sends no webhooks and fetches no exchanges prices until the list is fixed. The node could not read its gateway list; push a valid list.')
})

test('a list is saved only while the node still uses the challenge the page holds', () => {
    const reloaded = readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: 'current-challenge'})
    assert.equal(maySaveList('current-challenge', reloaded, undefined, undefined), true)
})

test('a page that holds another challenge than the node saves nothing, so it never switches the node back', () => {
    //another tab or device changed the key, or a switch reached the node and its answer was lost
    const switched = readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: 'next-challenge'})
    assert.equal(maySaveList('current-challenge', switched, undefined, undefined), false)
    //the node has no gateway settings any more
    assert.equal(maySaveList('current-challenge', readGatewaysState({}), undefined, undefined), false)
    //nothing was read
    assert.equal(maySaveList('current-challenge', null, undefined, undefined), false)
    assert.equal(maySaveList('current-challenge', undefined, undefined, undefined), false)
})

test('a list is not saved without a flag when the node reports one now: the save would clear it', () => {
    const reported = readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: 'current-challenge', signedOnly: false})
    assert.equal(maySaveList('current-challenge', reported, undefined, false), false)
    assert.equal(maySaveList('current-challenge', reported, false, false), true)
    assert.equal(maySaveList('current-challenge', reported, true, false), true)
    //a node that reports no flag is saved as before
    const plain = readGatewaysState({urls: ['http://203.0.114.7:8080'], challenge: 'current-challenge'})
    assert.equal(maySaveList('current-challenge', plain, undefined, undefined), true)
    assert.equal(maySaveList('current-challenge', plain), true)
})

test('the key switch uses the same rule: a flag-less switch of a node that reports one is not made', () => {
    const reported = readGatewaysState({urls: [], challenge: 'current-challenge', signedOnly: true})
    assert.equal(maySaveList('current-challenge', reported, undefined, true), false)
    assert.equal(maySaveList('current-challenge', reported, true, true), true)
})

test('a list is not saved when the node reports another flag than the one the page worked from', () => {
    const on = readGatewaysState({urls: [], challenge: 'current-challenge', signedOnly: true})
    const off = readGatewaysState({urls: [], challenge: 'current-challenge', signedOnly: false})
    assert.equal(maySaveList('current-challenge', on, false, false), false)
    assert.equal(maySaveList('current-challenge', off, true, true), false)
    assert.equal(maySaveList('current-challenge', on, true, true), true)
    assert.equal(maySaveList('current-challenge', off, false, false), true)
    assert.equal(maySaveList('current-challenge', on, true, undefined), false)
    assert.equal(maySaveList('current-challenge', off, false, undefined), false)
    //a node that reports no flag now is saved as before, whatever flag the page worked from
    const plain = readGatewaysState({urls: [], challenge: 'current-challenge'})
    assert.equal(maySaveList('current-challenge', plain, undefined, true), true)
    assert.equal(maySaveList('current-challenge', plain, undefined, false), true)
    assert.equal(maySaveList('current-challenge', plain, true, undefined), true)
})

test('the notice for gateway settings changed elsewhere', () => {
    assert.equal(changedElsewhereNotice, 'The gateway settings of the node were changed elsewhere. The page shows them now; repeat the action if it is still needed.')
})
