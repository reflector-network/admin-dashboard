import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createGatewayValidation, checkGatewayToAdd, decideGatewayToAdd, describeReplacement, listWithGateway, listWithoutGateway, unknownNodeRefusal, readGatewayAddress, checkSwitchList} from './gateway-validation.mjs'

/**
 * @param {Object<string, {status: string, error: string}>|Error} answers - what the orchestrator reports per gateway,
 * or how it fails
 * @return {{validate: function, posted: {urls: string[], keys: object, adding: boolean}[]}} a validation with its own
 * cache, and what it sent
 */
function setup(answers) {
    const posted = []
    const post = async (urls, keys, adding) => {
        posted.push({urls: [...urls], keys, adding})
        if (answers instanceof Error)
            throw answers
        return Object.fromEntries(urls.map(url => [url, answers[url]]))
    }
    const {validateGateways, checkGateways} = createGatewayValidation(post)
    return {validate: validateGateways, check: checkGateways, posted}
}

const a = 'http://203.0.114.1:8080'
const b = 'http://203.0.114.2:8080'
const keys = {validationKey: 'k1', signingKey: 'k2'}
const outdatedError = 'Gateway runs 1.0.7; 1.2.0 or later is needed. Create it again with the current script of the admin dashboard'

test('a gateway that validated as healthy is not probed again, so its keys are not sent again', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy', version: '1.2.0'}, [b]: {status: 'unreachable', error: 'Gateway request timed out'}})
    assert.deepEqual(await validate([a, b], keys), {[a]: 'healthy', [b]: 'unreachable (Gateway request timed out)'})
    assert.deepEqual(await validate([a, b], keys), {[a]: 'healthy', [b]: 'unreachable (Gateway request timed out)'})
    //the list is checked as it is, not as gateways about to be added
    assert.deepEqual(posted, [{urls: [a, b], keys, adding: false}, {urls: [b], keys, adding: false}])
})

test('when every gateway is known to be healthy, nothing is sent at all', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy'}})
    await validate([a], keys)
    assert.deepEqual(await validate([a], keys), {[a]: 'healthy'})
    assert.equal(posted.length, 1)
})

test('any other status is shown with its reason and is checked again next time', async () => {
    const {validate, posted} = setup({[a]: {status: 'outdated', version: '1.0.7', error: outdatedError}})
    assert.deepEqual(await validate([a], keys), {[a]: `outdated (${outdatedError})`})
    await validate([a], keys)
    assert.equal(posted.length, 2)
})

test('a healthy gateway is remembered for the same two keys only', async () => {
    const {validate, posted} = setup({[a]: {status: 'healthy'}})
    await validate([a], keys)
    await validate([a], {validationKey: 'k1', signingKey: 'k2'})
    //a changed signingKey probes again, and so does a changed validationKey
    await validate([a], {validationKey: 'k1', signingKey: 'k3'})
    await validate([a], {validationKey: 'k0', signingKey: 'k3'})
    assert.deepEqual(posted.map(call => call.keys), [keys, {validationKey: 'k1', signingKey: 'k3'}, {validationKey: 'k0', signingKey: 'k3'}])
})

test('a failed request reports its reason for every gateway it was for, and remembers nothing', async () => {
    const {validate, posted} = setup(new Error('urls[0] must use http or https'))
    assert.deepEqual(await validate([a, b], keys), {
        [a]: 'unknown (urls[0] must use http or https)',
        [b]: 'unknown (urls[0] must use http or https)'
    })
    await validate([a], keys)
    assert.equal(posted.length, 2)
})

test('the kind of each gateway is new, old, or null when the orchestrator could not tell', async () => {
    const {check} = setup({
        [a]: {status: 'healthy', kind: 'new'},
        [b]: {status: 'outdated', kind: 'old'},
        [x]: {status: 'unreachable'},
        [y]: {status: 'unreachable', kind: 'newer'}
    })
    const {statuses, kinds} = await check([a, b, x, y], keys)
    assert.deepEqual(kinds, {[a]: 'new', [b]: 'old', [x]: null, [y]: null})
    assert.deepEqual(statuses, {[a]: 'healthy', [b]: 'outdated', [x]: 'unreachable', [y]: 'unreachable'})
})

test('a remembered gateway is new, and is not asked about', async () => {
    const {check, posted} = setup({[a]: {status: 'healthy', kind: 'new'}})
    await check([a], keys)
    assert.deepEqual(await check([a], keys), {statuses: {[a]: 'healthy'}, kinds: {[a]: 'new'}, failed: false})
    assert.equal(posted.length, 1)
})

test('a fresh check asks about every gateway, also a remembered one', async () => {
    const {check, posted} = setup({[a]: {status: 'healthy', kind: 'new'}, [b]: {status: 'outdated', kind: 'old'}})
    await check([a], keys)
    const result = await check([a, b], keys, {fresh: true})
    assert.deepEqual(posted[1], {urls: [a, b], keys, adding: false})
    assert.deepEqual(result.kinds, {[a]: 'new', [b]: 'old'})
})

test('a gateway that a fresh check finds outdated is forgotten and asked again by the next plain check', async () => {
    const answers = {[a]: {status: 'healthy', kind: 'new'}}
    const {check, posted} = setup(answers)
    await check([a], keys)
    answers[a] = {status: 'outdated', kind: 'old'}
    assert.equal((await check([a], keys, {fresh: true})).statuses[a], 'outdated')
    answers[a] = {status: 'healthy', kind: 'new'}
    assert.equal((await check([a], keys)).statuses[a], 'healthy')
    assert.equal(posted.length, 3)
})

test('a failed request gives unknown and null kinds, also for a fresh check, and says it failed', async t => {
    t.mock.method(console, 'error', () => {})
    const {check} = setup(new Error('boom'))
    const expected = {statuses: {[a]: 'unknown (boom)'}, kinds: {[a]: null}, failed: true}
    assert.deepEqual(await check([a], keys), expected)
    assert.deepEqual(await check([a], keys, {fresh: true}), expected)
})

/**
 * @param {{status: string, error: string}|Error} answer - what the orchestrator reports for the gateway, or how it fails
 * @return {function} the orchestrator call
 */
function orchestrator(answer) {
    return async () => {
        if (answer instanceof Error)
            throw answer
        return answer === undefined ? {} : {[a]: answer}
    }
}

test('both keys go to the orchestrator, and adding is flagged', async () => {
    const calls = []
    const post = async (urls, keys, adding) => {
        calls.push({urls, keys, adding})
        return {[urls[0]]: {status: 'healthy'}}
    }
    const keys = {validationKey: 'k1', signingKey: 'k2'}
    assert.equal(await checkGatewayToAdd(post, 'http://203.0.114.7:8080', keys), null)
    assert.deepEqual(calls, [{urls: ['http://203.0.114.7:8080'], keys, adding: true}])
})

test('a gateway that is not healthy is not added, and the reason is the orchestrator\'s', async () => {
    const refused = 'Gateway did not take a signed request: it is older than 1.2.0, the key is wrong, or its clock is more than 2 minutes off'
    assert.equal(await checkGatewayToAdd(orchestrator({status: 'unreachable', error: refused}), a, keys), refused)
    assert.equal(await checkGatewayToAdd(orchestrator({status: 'outdated', version: '1.0.7', error: outdatedError}), a, keys), outdatedError)
    assert.equal(await checkGatewayToAdd(orchestrator({status: 'alive'}), a, keys), 'The gateway is alive, not healthy')
    //healthy with an error is not healthy
    assert.equal(await checkGatewayToAdd(orchestrator({status: 'healthy', error: 'Clock is off'}), a, keys), 'Clock is off')
})

test('a gateway is not added when the check itself fails or reports nothing for it', async () => {
    assert.equal(await checkGatewayToAdd(orchestrator(new Error('urls[0] must use http or https')), a, keys),
        'urls[0] must use http or https')
    assert.equal(await checkGatewayToAdd(orchestrator(undefined), a, keys), 'The gateway is not validated, not healthy')
    assert.equal(await checkGatewayToAdd(orchestrator(new Error('')), a, keys), 'validation request failed')
})

test('the orchestrator\'s refusal for an old node is shown as it is', async () => {
    const post = async () => {
        throw new Error('Update the node to 0.14.0 or later before adding a gateway: a new gateway takes signed requests only, and the node reports 0.13.2')
    }
    assert.match(await checkGatewayToAdd(post, 'http://203.0.114.7:8080', {validationKey: 'k1', signingKey: 'k2'}), /^Update the node to 0\.14\.0/)
})

const withoutCheck = `The orchestrator does not know this node yet, so it could not check the gateway. Add ${a} without the check?`
//the orchestrator's answers as the dashboard receives them: readApiResponse rejects with the text of the answer
const oldNode = 'Bad request. Update the node to 0.14.0 or later before adding a gateway: a new gateway takes signed requests only, and the node reports 0.13.2'

test('the refusal of a key the orchestrator does not know is its 401 text, whole', () => {
    assert.equal(unknownNodeRefusal, 'Unauthorized. Pubkey is not registered')
})

test('a healthy gateway is added after the usual question, in the first setup and on the gateway page', async () => {
    const healthy = orchestrator({status: 'healthy', version: '1.2.0'})
    assert.deepEqual(await decideGatewayToAdd(healthy, a, keys), {question: `Add ${a} to the gateway list?`})
    assert.deepEqual(await decideGatewayToAdd(healthy, a, keys, true), {question: `Add ${a} to the gateway list?`})
})

test('in the first setup, a gateway the orchestrator could not check because it does not know the node may be added without the check', async () => {
    assert.deepEqual(await decideGatewayToAdd(orchestrator(new Error(unknownNodeRefusal)), a, keys, true), {question: withoutCheck})
})

test('on the gateway page, a check that could not be made blocks', async () => {
    assert.deepEqual(await decideGatewayToAdd(orchestrator(new Error(unknownNodeRefusal)), a, keys), {refusal: unknownNodeRefusal})
    assert.deepEqual(await decideGatewayToAdd(orchestrator(new Error(unknownNodeRefusal)), a, keys, false), {refusal: unknownNodeRefusal})
})

test('in the first setup every other outcome blocks as on the gateway page', async () => {
    const refused = 'Gateway did not take a signed request: it is older than 1.2.0, the key is wrong, or its clock is more than 2 minutes off'
    const blocked = [
        //the node is older than 0.14.0
        [new Error(oldNode), oldNode],
        //the gateway is not healthy
        [{status: 'unreachable', error: refused}, refused],
        [{status: 'outdated', version: '1.0.7', error: outdatedError}, outdatedError],
        //the request did not reach the orchestrator
        [new TypeError('Failed to fetch'), 'Failed to fetch'],
        //another refusal of the key
        [new Error('Unauthorized. Invalid nonce'), 'Unauthorized. Invalid nonce'],
        [new Error(`Bad request. ${unknownNodeRefusal}`), `Bad request. ${unknownNodeRefusal}`],
        //a gateway's own reason is never taken for the refusal of the request, whatever it reads
        [{status: 'unreachable', error: unknownNodeRefusal}, unknownNodeRefusal]
    ]
    for (const [answer, refusal] of blocked)
        assert.deepEqual(await decideGatewayToAdd(orchestrator(answer), a, keys, true), {refusal}, refusal)
})

const x = 'http://203.0.114.24:8080'
const y = 'http://203.0.114.25:8080'
const added = {question: `Add ${y} to the gateway list?`}

test('a checked gateway joins the list as it is when the operator confirms, not as it was at the click', () => {
    //X was checked and saved while Y waited: Y joins the list that holds X
    assert.deepEqual(listWithGateway([a, x], y, added), [a, x, y])
    //B was removed while X was checked: the list saved is the one without B
    const atClick = [a, b]
    const now = [a]
    assert.deepEqual(listWithGateway(now, x, added), [a, x])
    assert.equal(listWithGateway(now, x, added).includes(atClick[1]), false)
    //the first setup: a gateway the orchestrator did not know the node for joins the same way
    assert.deepEqual(listWithGateway([], x, {question: withoutCheck}), [x])
})

test('the list it is given is not changed', () => {
    const now = [a]
    listWithGateway(now, x, added)
    assert.deepEqual(now, [a])
})

test('nothing is saved for a refused gateway, or for one the list already holds', () => {
    assert.equal(listWithGateway([a], x, {refusal: 'Gateway runs 1.0.7'}), null)
    assert.equal(listWithGateway([a, x], x, added), null)
    assert.equal(listWithGateway([a], x, undefined), null)
    assert.equal(listWithGateway([a], x, {}), null)
})

test('an outdated gateway is shown with the way to replace it, or with the node update that comes first', () => {
    const outdated = `outdated (${outdatedError})`
    assert.equal(describeReplacement(outdated, 'offered'),
        'To replace it, remove the old container on its server and run the docker run line of the script under "Add gateway". The address stays in the list.')
    assert.equal(describeReplacement(outdated, 'tooOld'), 'Update the node to 0.14.0 or later, then replace this gateway.')
    assert.equal(describeReplacement('outdated', 'offered').startsWith('To replace it'), true)
    for (const status of ['healthy', 'unreachable (Gateway request timed out)', 'unknown (outdated)', '', undefined, null])
        assert.equal(describeReplacement(status, 'offered'), null, String(status))
})

test('while the node\'s version is not known an outdated gateway gets no advice to replace it', () => {
    //the replacement runs the script of a new gateway, which a node below 0.14.0 cannot use
    assert.equal(describeReplacement(`outdated (${outdatedError})`, 'waiting'), null)
    assert.equal(describeReplacement('outdated', 'waiting'), null)
})

test('an answer of the orchestrator is not a failed check, whatever it says of the gateways', async () => {
    const {check} = setup({[a]: {status: 'unreachable'}})
    assert.equal((await check([a], keys)).failed, false)
    assert.equal((await check([a], keys, {fresh: true})).failed, false)
})

test('the list without a gateway: first, middle, last, and the input is not changed', () => {
    const list = [a, b, x]
    assert.deepEqual(listWithoutGateway(list, a), [b, x])
    assert.deepEqual(listWithoutGateway(list, b), [a, x])
    assert.deepEqual(listWithoutGateway(list, x), [a, b])
    assert.deepEqual(list, [a, b, x])
})

test('the list without a gateway that is not in it, or from an empty list, is null', () => {
    assert.equal(listWithoutGateway([a, b], x), null)
    assert.equal(listWithoutGateway([], a), null)
})

test('readGatewayAddress reads an address or refuses it', () => {
    assert.deepEqual(readGatewayAddress('203.0.114.7', '8080'), {url: 'http://203.0.114.7:8080'})
    for (const [ip, port] of [['1.2.3', '8080'], ['1.2.3.256', '8080']])
        assert.deepEqual(readGatewayAddress(ip, port), {refusal: 'Invalid IP address'})
    for (const port of ['0', '65536'])
        assert.deepEqual(readGatewayAddress('1.2.3.4', port), {refusal: 'Invalid server port number'})
})

test('checkSwitchList makes one adding-mode request and maps the answer', async () => {
    const posted = []
    const post = (urls, postedKeys, adding) => {
        posted.push({urls, postedKeys, adding})
        return Promise.resolve({[a]: {status: 'healthy', kind: 'new'}, [b]: {status: 'unreachable', error: 'down'}})
    }
    const result = await checkSwitchList(post, [a, b], keys)
    assert.equal(posted.length, 1)
    assert.equal(posted[0].adding, true)
    assert.equal(posted[0].postedKeys, keys)
    assert.deepEqual(result, {statuses: {[a]: 'healthy', [b]: 'unreachable (down)'}, kinds: {[a]: 'new', [b]: null}, failed: false})
})

test('checkSwitchList gives unknown for each gateway when the request fails, and posts nothing for an empty list', async () => {
    const failing = () => Promise.reject(new Error('no route'))
    assert.deepEqual(await checkSwitchList(failing, [a, b], keys), {
        statuses: {[a]: 'unknown (no route)', [b]: 'unknown (no route)'},
        kinds: {[a]: null, [b]: null},
        failed: true
    })
    let calls = 0
    const counting = () => {
        calls++
        return Promise.resolve({})
    }
    assert.deepEqual(await checkSwitchList(counting, [], keys), {statuses: {}, kinds: {}, failed: false})
    assert.equal(calls, 0)
})
