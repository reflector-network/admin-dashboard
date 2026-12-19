import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {toSortedJson} from './sorted-json.mjs'
import * as fixture from './config-identity.fixture.mjs'
import {
    checkApprovals,
    computeConfigHash,
    computeConfigurationHashes,
    computeSignaturePayloadHash,
    findLastApprovedConfig,
    findOwnApproval,
    getMajority,
    readHistory,
    sha256Hex
} from './config-identity.mjs'

const {Keypair} = createRequire(import.meta.url)('@stellar/stellar-sdk')

//the check the page runs, with the SDK this test loads
function verify(pubkey, payloadHashHex, signatureHex) {
    try {
        return Keypair.fromPublicKey(pubkey).verify(Buffer.from(payloadHashHex, 'hex'), Buffer.from(signatureHex, 'hex'))
    } catch (e) {
        return false
    }
}

const keypairs = count => Array.from({length: count}, () => Keypair.random())

function makeConfig(members, label = 'config') {
    return {
        network: 'testnet',
        minDate: 0,
        nodes: Object.fromEntries(members.map((kp, i) => [kp.publicKey(), {
            pubkey: kp.publicKey(),
            url: `wss://node${i}.example.com:30347`,
            domain: `node${i}.example.com`
        }])),
        contracts: {CORACLE: {type: 'oracle', timeframe: 300000, assets: [{type: 2, code: label}]}}
    }
}

let nextNonce = 1765880000000

async function approve(kp, config, {rejected = false, nonce = nextNonce++} = {}) {
    const payloadHash = await computeSignaturePayloadHash(config, kp.publicKey(), nonce, rejected)
    const signature = Buffer.from(kp.sign(Buffer.from(payloadHash, 'hex'))).toString('hex')
    return {pubkey: kp.publicKey(), signature, nonce, rejected}
}

const approveAll = (members, config) => Promise.all(members.map(kp => approve(kp, config)))

//a signature made by another key, put under the member's key
async function signWithOtherKey(kp, config) {
    return {...await approve(Keypair.random(), config), pubkey: kp.publicKey()}
}

function reverseKeys(value) {
    if (!value || typeof value !== 'object')
        return value
    if (Array.isArray(value))
        return value.map(reverseKeys)
    const reversed = {}
    for (const key of Object.keys(value).reverse()) {
        reversed[key] = reverseKeys(value[key])
    }
    return reversed
}

//R1: the page's own hash

test('the page computes the config hash the shared library computes', async () => {
    assert.equal(await computeConfigHash(fixture.config), fixture.hash)
})

test('the page computes the signature payload hashes the shared library computes, for approvals and a rejection', async () => {
    assert.equal(fixture.signatures.length, fixture.payloadHashes.length)
    for (const [i, signature] of fixture.signatures.entries()) {
        const {pubkey, nonce, rejected} = signature
        assert.equal(await computeSignaturePayloadHash(fixture.config, pubkey, nonce, rejected), fixture.payloadHashes[i])
    }
})

test('the hash does not depend on the order of keys', async () => {
    const reversed = reverseKeys(fixture.config)
    assert.notEqual(JSON.stringify(reversed), JSON.stringify(fixture.config))
    assert.equal(await computeConfigHash(reversed), fixture.hash)
})

test('sha256Hex is SHA-256 over the UTF-8 text', async () => {
    assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    assert.equal(await sha256Hex('nœud é'), createHash('sha256').update(Buffer.from('nœud é', 'utf8')).digest('hex'))
})

test('the page hashes the configs of a configuration answer and never reads the answer\'s own hash field', async () => {
    const pending = {...fixture.config, minDate: 1}
    const answer = {
        currentConfig: {config: {config: fixture.config, signatures: fixture.signatures, status: 'applied'}, hash: 'f'.repeat(64)},
        pendingConfig: {config: {config: pending, signatures: [], status: 'voting'}, hash: fixture.hash}
    }
    assert.deepEqual(await computeConfigurationHashes(answer), {current: fixture.hash, pending: await computeConfigHash(pending)})
    assert.deepEqual(await computeConfigurationHashes({...answer, pendingConfig: null}), {current: fixture.hash, pending: null})
    assert.deepEqual(await computeConfigurationHashes(undefined), {current: null, pending: null})
})

//R2: the page checks approvals

test('the majority of a node set is floor(n / 2) + 1', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 7, 8].map(getMajority), [1, 2, 2, 3, 3, 4, 5])
})

test('a config passes at exactly floor(n / 2) + 1 valid approvals and fails one below', async () => {
    for (const n of [7, 8]) {
        const members = keypairs(n)
        const config = makeConfig(members)
        const majority = Math.floor(n / 2) + 1
        const enough = await approveAll(members.slice(0, majority), config)
        assert.deepEqual(await checkApprovals(config, enough, verify), {approvals: majority, majority, passes: true})
        assert.deepEqual(await checkApprovals(config, enough.slice(1), verify), {approvals: majority - 1, majority, passes: false})
    }
})

test('signatures by another key do not count, nor approvals of another config', async () => {
    const members = keypairs(7)
    const config = makeConfig(members)
    const wrongKey = await Promise.all(members.slice(0, 4).map(kp => signWithOtherKey(kp, config)))
    assert.deepEqual(await checkApprovals(config, wrongKey, verify), {approvals: 0, majority: 4, passes: false})
    const ofOther = await approveAll(members.slice(0, 4), makeConfig(members, 'other'))
    assert.deepEqual(await checkApprovals(config, ofOther, verify), {approvals: 0, majority: 4, passes: false})
    const damaged = (await approveAll(members.slice(0, 4), config)).map(entry => ({...entry, signature: entry.signature.slice(0, 64)}))
    assert.deepEqual(await checkApprovals(config, damaged, verify), {approvals: 0, majority: 4, passes: false})
})

test('approvals from keys outside the node set do not count', async () => {
    const members = keypairs(7)
    const config = makeConfig(members)
    const signatures = [...await approveAll(members.slice(0, 3), config), ...await approveAll(keypairs(4), config)]
    assert.deepEqual(await checkApprovals(config, signatures, verify), {approvals: 3, majority: 4, passes: false})
})

test('a key with two entries counts zero', async () => {
    const members = keypairs(7)
    const config = makeConfig(members)
    const twice = [...await approveAll(members.slice(0, 3), config), await approve(members[3], config), await approve(members[3], config)]
    assert.deepEqual(await checkApprovals(config, twice, verify), {approvals: 3, majority: 4, passes: false})
    const approvedAndRejected = [...await approveAll(members.slice(0, 4), config), await approve(members[0], config, {rejected: true})]
    assert.deepEqual(await checkApprovals(config, approvedAndRejected, verify), {approvals: 3, majority: 4, passes: false})
})

test('rejections do not make up the count', async () => {
    const members = keypairs(7)
    const config = makeConfig(members)
    const signatures = [...await approveAll(members.slice(0, 3), config), await approve(members[3], config, {rejected: true})]
    assert.deepEqual(await checkApprovals(config, signatures, verify), {approvals: 3, majority: 4, passes: false})
})

test('the fixture\'s two approvals pass in its three-node set, and its rejection does not count', async () => {
    assert.deepEqual(await checkApprovals(fixture.config, fixture.signatures, verify), {approvals: 2, majority: 2, passes: true})
    assert.deepEqual(await checkApprovals(fixture.config, fixture.signatures.slice(1), verify), {approvals: 1, majority: 2, passes: false})
})

test('entries that are not signature objects are passed over', async () => {
    const signatures = [null, 'text', {signature: 'ab'}, ...fixture.signatures]
    assert.deepEqual(await checkApprovals(fixture.config, signatures, verify), {approvals: 2, majority: 2, passes: true})
    assert.deepEqual(await checkApprovals(fixture.config, undefined, verify), {approvals: 0, majority: 2, passes: false})
})

//R2, amended: the current config is checked in its own node set only; the panels decide what a failed check blocks

test('a config whose approvals do not verify fails the check', async () => {
    const members = keypairs(7)
    const real = makeConfig(members, 'real')
    const realSignatures = await approveAll(members.slice(0, 5), real)
    assert.equal((await checkApprovals(real, realSignatures, verify)).passes, true)
    const otherConfig = makeConfig(members, 'other')
    //the approvals of another config, two signed with another key, and one of a key the config does not list
    const signatures = [
        ...realSignatures.map(entry => ({...entry})),
        ...await Promise.all(members.slice(5).map(kp => signWithOtherKey(kp, otherConfig))),
        await approve(Keypair.random(), otherConfig)
    ]
    assert.deepEqual(await checkApprovals(otherConfig, signatures, verify), {approvals: 0, majority: 4, passes: false})
})

//R3: the operator's last approved config

function stubPages(pages) {
    const calls = []
    function fetchPage(page) {
        calls.push(page)
        return Promise.resolve(pages[page - 1] ?? [])
    }
    return {fetchPage, calls}
}

const filler = (count, from = 0) => Array.from({length: count}, (_, i) => ({
    id: 'r' + (from + i),
    config: {minDate: from + i, nodes: {}},
    signatures: [{pubkey: 'GOTHER', signature: 'ab', nonce: 1, rejected: false}],
    status: 'replaced'
}))

test('the history is read page by page, newest first, up to 5 pages of 100', async () => {
    const pages = Array.from({length: 7}, (_, p) => filler(100, p * 100))
    const {fetchPage, calls} = stubPages(pages)
    const records = await readHistory(fetchPage)
    assert.deepEqual(calls, [1, 2, 3, 4, 5])
    assert.deepEqual(records.map(r => r.id), pages.slice(0, 5).flat().map(r => r.id))
})

test('the history read stops at a page shorter than the page size', async () => {
    const short = stubPages([filler(100), filler(100, 100), filler(40, 200), filler(100, 300)])
    assert.equal((await readHistory(short.fetchPage)).length, 240)
    assert.deepEqual(short.calls, [1, 2, 3])
    const empty = stubPages([])
    assert.deepEqual(await readHistory(empty.fetchPage), [])
    assert.deepEqual(empty.calls, [1])
})

test('a history page that is not a list stops the read with an error', async () => {
    await assert.rejects(readHistory(() => Promise.resolve({error: 'Unauthorized'})))
})

test('the operator\'s approval with the highest nonce wins over a newer record', async () => {
    const operator = Keypair.random()
    const others = keypairs(2)
    const newer = makeConfig([operator, ...others], 'newer')
    const older = makeConfig([operator, ...others], 'older')
    const records = [
        {config: newer, signatures: [await approve(others[0], newer, {nonce: 9000}), await approve(operator, newer, {nonce: 1000})], status: 'replaced'},
        {config: older, signatures: [await approve(operator, older, {nonce: 2000})], status: 'replaced'}
    ]
    assert.deepEqual(await findLastApprovedConfig(records, operator.publicKey(), null, verify), {
        config: older, hash: await computeConfigHash(older), approvedAt: 2000
    })
})

test('an approval that does not verify, or a rejection of the operator, does not count', async () => {
    const operator = Keypair.random()
    const unverifiedConfig = makeConfig([operator], 'unverified')
    const rejectedConfig = makeConfig([operator], 'rejected')
    const approvedConfig = makeConfig([operator], 'approved')
    const unverified = await approve(Keypair.random(), unverifiedConfig, {nonce: 5000})
    const records = [
        {config: unverifiedConfig, signatures: [{...unverified, pubkey: operator.publicKey()}], status: 'replaced'},
        {config: rejectedConfig, signatures: [await approve(operator, rejectedConfig, {nonce: 4000, rejected: true})], status: 'rejected'},
        {config: approvedConfig, signatures: [await approve(operator, approvedConfig, {nonce: 1000})], status: 'replaced'}
    ]
    assert.deepEqual(await findLastApprovedConfig(records, operator.publicKey(), null, verify), {
        config: approvedConfig, hash: await computeConfigHash(approvedConfig), approvedAt: 1000
    })
})

test('the record of the config shown in the panel is skipped', async () => {
    const operator = Keypair.random()
    const shown = makeConfig([operator], 'shown')
    const earlier = makeConfig([operator], 'earlier')
    const records = [
        {config: shown, signatures: [await approve(operator, shown, {nonce: 5000})], status: 'voting'},
        {config: earlier, signatures: [await approve(operator, earlier, {nonce: 1000})], status: 'applied'}
    ]
    const last = await findLastApprovedConfig(records, operator.publicKey(), await computeConfigHash(shown), verify)
    assert.equal(last.config, earlier)
    assert.equal(last.approvedAt, 1000)
    assert.equal(await findLastApprovedConfig(records.slice(0, 1), operator.publicKey(), await computeConfigHash(shown), verify), null)
})

test('no approval of the operator in 500 records gives null, and the record after them is not read', async () => {
    const operator = Keypair.random()
    const approved = makeConfig([operator], 'approved')
    const sixthPage = [{config: approved, signatures: [await approve(operator, approved)], status: 'replaced'}]
    const {fetchPage, calls} = stubPages([...Array.from({length: 5}, (_, p) => filler(100, p * 100)), sixthPage])
    const records = await readHistory(fetchPage)
    assert.deepEqual(calls, [1, 2, 3, 4, 5])
    assert.equal(await findLastApprovedConfig(records, operator.publicKey(), null, verify), null)
    assert.notEqual(await findLastApprovedConfig(sixthPage, operator.publicKey(), null, verify), null)
})

test('findOwnApproval gives the operator\'s verifying approval, and nothing for a rejection, an approval that does not verify or another key', async () => {
    const [first, second, third] = fixture.pubkeys
    assert.deepEqual(await findOwnApproval(fixture.config, fixture.signatures, second, verify), fixture.signatures[1])
    assert.equal(await findOwnApproval(fixture.config, fixture.signatures, third, verify), null)
    assert.equal(await findOwnApproval(fixture.config, fixture.signatures, Keypair.random().publicKey(), verify), null)
    const swapped = [{...fixture.signatures[0], signature: fixture.signatures[1].signature}]
    assert.equal(await findOwnApproval(fixture.config, swapped, first, verify), null)
})

test('an approval stored with no usable nonce does not count and is not found, though it verifies over a payload without one', async () => {
    const [operator, other, third] = keypairs(3)
    const config = makeConfig([operator, other, third])
    //the payload the shared library refuses to build: the signer's key, a colon and the config with no nonce
    const noNonceHash = createHash('sha256').update(operator.publicKey() + ':' + toSortedJson(config)).digest('hex')
    const signature = Buffer.from(operator.sign(Buffer.from(noNonceHash, 'hex'))).toString('hex')
    for (const nonce of [undefined, 0, -5, 1.5, '1700000000000']) {
        const entry = {pubkey: operator.publicKey(), signature, ...(nonce === undefined ? {} : {nonce}), rejected: false}
        const counted = await checkApprovals(config, [entry], verify)
        assert.equal(counted.approvals, 0, `nonce ${nonce} counted`)
        assert.equal(await findOwnApproval(config, [entry], operator.publicKey(), verify), null, `nonce ${nonce} found`)
    }
})
