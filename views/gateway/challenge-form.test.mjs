import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {challengeTexts, isSignableChallenge, makeChallenge, readSetupChallenge, readUploadedGateways} from './challenge-form.mjs'
import {looseLastCharacter, refusedChallenges, valid32} from './challenge-form.fixture.mjs'

const base64Of = bytes => Buffer.from(bytes).toString('base64')

function createStorage() {
    const items = new Map()
    return {
        items,
        getItem: key => (items.has(key) ? items.get(key) : null),
        setItem: (key, value) => items.set(key, String(value)),
        removeItem: key => items.delete(key)
    }
}

test('the node\'s UUID and the dashboard\'s base64 are signable', () => {
    assert.equal(isSignableChallenge(randomUUID()), true)
    assert.equal(isSignableChallenge(valid32), true)
})

test('every other form is refused', () => {
    assert.notEqual(Buffer.from(looseLastCharacter, 'base64').toString('base64'), looseLastCharacter)
    for (const value of refusedChallenges)
        assert.equal(isSignableChallenge(value), false, String(value))
})

test('makeChallenge gives a signable value of 44 characters from the given bytes', () => {
    const challenge = makeChallenge(size => new Uint8Array(size).fill(3))
    assert.equal(challenge.length, 44)
    assert.equal(challenge, base64Of(new Uint8Array(32).fill(3)))
    assert.equal(isSignableChallenge(challenge), true)
    assert.equal(isSignableChallenge(makeChallenge()), true)
})

test('the setup challenge keeps a stored signable value, and replaces one in another form or none', () => {
    const storage = createStorage()
    storage.setItem('tmp_challenge', valid32)
    assert.equal(readSetupChallenge(storage, () => new Uint8Array(32)), valid32)
    for (const stored of ['abc', null]) {
        const other = createStorage()
        if (stored !== null)
            other.setItem('tmp_challenge', stored)
        const made = readSetupChallenge(other, size => new Uint8Array(size).fill(9))
        assert.equal(made, base64Of(new Uint8Array(32).fill(9)))
        assert.equal(other.getItem('tmp_challenge'), made)
    }
})

test('an uploaded file is read, or refused with the reason', () => {
    assert.deepEqual(readUploadedGateways('not json'), {refusal: 'Invalid file format'})
    assert.deepEqual(readUploadedGateways('[]'), {refusal: 'Invalid file format'})
    assert.deepEqual(readUploadedGateways('null'), {refusal: 'Invalid file format'})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: []})), {refusal: 'Invalid challenge'})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: [], challenge: ''})), {refusal: 'Invalid challenge'})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: [], challenge: 5})), {refusal: 'Invalid challenge'})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: ['http://203.0.114.7:8080'], challenge: 'plain'})), {refusal: challengeTexts.uploadRefused})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: ['http://203.0.114.7:8080'], challenge: valid32})),
        {gateways: ['http://203.0.114.7:8080'], challenge: valid32, warning: null})
    assert.deepEqual(readUploadedGateways(JSON.stringify({urls: [], challenge: valid32})),
        {gateways: [], challenge: valid32, warning: 'The file doesn\'t contain gateway URLs'})
    assert.deepEqual(readUploadedGateways(JSON.stringify({challenge: valid32})),
        {gateways: [], challenge: valid32, warning: 'The file doesn\'t contain gateway URLs'})
})

test('the texts', () => {
    assert.equal(challengeTexts.updateNodeFirst, 'Update the node to 0.14.0 or later first, then change the gateway key here.')
    assert.equal(challengeTexts.newChallengeLink, 'Make a new challenge')
    assert.equal(challengeTexts.confirmNewChallenge, 'Save the empty gateway list with a new challenge?')
    assert.equal(challengeTexts.newChallengeSaved, 'The node uses a new gateway challenge.')
})
