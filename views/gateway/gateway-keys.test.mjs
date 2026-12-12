import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deriveGatewayKeys, signingLabel} from './gateway-keys.mjs'

test('the signing label is the one the node puts in front of the challenge', () => {
    assert.equal(signingLabel, 'gateway-signing:')
})

test('two keys from one challenge: the challenge itself, and the challenge behind the signing label', async () => {
    const asked = []
    const signData = async text => {
        asked.push(text)
        return text === 'abc' ? '00ff' : 'a1b2'
    }
    assert.deepEqual(await deriveGatewayKeys('abc', signData), {validationKey: 'AP8=', signingKey: 'obI='})
    assert.deepEqual(asked, ['abc', 'gateway-signing:abc'])
})

test('a wallet that refuses a signature gives no keys', async () => {
    await assert.rejects(deriveGatewayKeys('abc', async text => {
        if (text !== 'abc')
            throw new Error('refused')
        return '00'
    }), /refused/)
    //a refused first signature is not followed by a second request
    const asked = []
    await assert.rejects(deriveGatewayKeys('abc', async text => {
        asked.push(text)
        throw new Error('refused')
    }), /refused/)
    assert.deepEqual(asked, ['abc'])
})
