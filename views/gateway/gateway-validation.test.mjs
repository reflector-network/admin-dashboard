import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createGatewayValidation} from './gateway-validation.mjs'

/**
 * @param {Object<string, {status: string, error: string}>} answers - what the orchestrator reports per gateway
 * @return {{validate: function, posted: string[][]}} a validation with its own cache, and the url lists it sent
 */
function setup(answers) {
    const posted = []
    const post = async (urls, validationKey) => {
        posted.push([...urls, `key=${validationKey}`])
        if (answers instanceof Error)
            throw answers
        return Object.fromEntries(urls.map(url => [url, answers[url]]))
    }
    return {validate: createGatewayValidation(post), posted}
}

const a = 'http://203.0.114.1:8080'
const b = 'http://203.0.114.2:8080'

test('a gateway that validated as healthy is not probed again, so its key is not sent again', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy', version: '1.1.0'}, [b]: {status: 'unreachable', error: 'Gateway request timed out'}})
    assert.deepEqual(await validate([a, b], 'k'), {[a]: 'healthy', [b]: 'unreachable (Gateway request timed out)'})
    assert.deepEqual(await validate([a, b], 'k'), {[a]: 'healthy', [b]: 'unreachable (Gateway request timed out)'})
    assert.deepEqual(posted, [[a, b, 'key=k'], [b, 'key=k']])
})

test('when every gateway is known to be healthy, nothing is sent at all', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy'}})
    await validate([a], 'k')
    assert.deepEqual(await validate([a], 'k'), {[a]: 'healthy'})
    assert.equal(posted.length, 1)
})

test('any other status is shown with its reason and is checked again next time', async () => {
    const {validate, posted} = setup({[a]: {status: 'outdated', version: '1.0.7', error: 'Gateway runs 1.0.7; 1.1.0 or later is needed'}})
    assert.deepEqual(await validate([a], 'k'), {[a]: 'outdated (Gateway runs 1.0.7; 1.1.0 or later is needed)'})
    await validate([a], 'k')
    assert.equal(posted.length, 2)
})

test('a gateway is validated again under a new key', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy'}})
    await validate([a], 'old')
    await validate([a], 'new')
    assert.deepEqual(posted, [[a, 'key=old'], [a, 'key=new']])
})

test('a failed request reports its reason for every gateway it was for, and remembers nothing', async () => {
    const {validate, posted} = setup(new Error('urls[0] must use http or https'))
    assert.deepEqual(await validate([a, b], 'k'), {
        [a]: 'unknown (urls[0] must use http or https)',
        [b]: 'unknown (urls[0] must use http or https)'
    })
    await validate([a], 'k')
    assert.equal(posted.length, 2)
})
