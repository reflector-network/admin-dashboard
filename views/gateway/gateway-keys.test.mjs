import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {deriveGatewayKeys, signingLabel} from './gateway-keys.mjs'
import {challengeTexts} from './challenge-form.mjs'
import {refusedChallenges, valid32} from './challenge-form.fixture.mjs'

const uuid = randomUUID()

test('the signing label is the one the node puts in front of the challenge', () => {
    assert.equal(signingLabel, 'gateway-signing:')
})

test('two keys from one challenge: the challenge itself, and the challenge behind the signing label', async () => {
    const asked = []
    const signData = async text => {
        asked.push(text)
        return text === uuid ? '00ff' : 'a1b2'
    }
    assert.deepEqual(await deriveGatewayKeys(uuid, signData), {validationKey: 'AP8=', signingKey: 'obI='})
    assert.deepEqual(asked, [uuid, 'gateway-signing:' + uuid])
})

test('a challenge in base64 of 32 bytes is signed as it is, then behind the signing label', async () => {
    const asked = []
    const keys = await deriveGatewayKeys(valid32, text => {
        asked.push(text)
        return Promise.resolve(text === valid32 ? '00ff' : 'a1b2')
    })
    assert.deepEqual(keys, {validationKey: 'AP8=', signingKey: 'obI='})
    assert.deepEqual(asked, [valid32, 'gateway-signing:' + valid32])
})

test('a wallet that refuses a signature gives no keys', async () => {
    await assert.rejects(deriveGatewayKeys(uuid, async text => {
        if (text !== uuid)
            throw new Error('refused')
        return '00'
    }), /refused/)
    //a refused first signature is not followed by a second request
    const asked = []
    await assert.rejects(deriveGatewayKeys(uuid, async text => {
        asked.push(text)
        throw new Error('refused')
    }), /refused/)
    assert.deepEqual(asked, [uuid])
})

test('the wallet is never asked for a challenge in another form', async () => {
    for (const challenge of refusedChallenges) {
        let asked = 0
        await assert.rejects(deriveGatewayKeys(challenge, () => {
            asked++
            return Promise.resolve('00')
        }), {message: challengeTexts.refused})
        assert.equal(asked, 0, String(challenge))
    }
})
