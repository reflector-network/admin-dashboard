import {test} from 'node:test'
import assert from 'node:assert/strict'
import {
    isNodeTooOld,
    minNodeVersion,
    readNodeVersion,
    nodeTooOldNotice,
    firstSetupScriptNote,
    gatewayOffer,
    waitingForVersionNotice,
    versionRetryInterval
} from './node-version.mjs'

test('the lowest node version for a new gateway is 0.14.0', () => {
    assert.equal(minNodeVersion, '0.14.0')
})

test('a node below 0.14.0 is too old; an unknown version is not', () => {
    for (const version of ['0.13.2', '0.9.9', 'dev'])
        assert.equal(isNodeTooOld(version), true, version)
    for (const version of ['0.14.0', 'v0.14.0-rc3', '0.15.1', '1.0.0', undefined, null, ''])
        assert.equal(isNodeTooOld(version), false, String(version))
})

test('the numbers are compared one by one, not as text', () => {
    assert.equal(isNodeTooOld('0.13.10'), true)
    assert.equal(isNodeTooOld('0.14.10'), false)
    assert.equal(isNodeTooOld('0.100.0'), false)
    assert.equal(isNodeTooOld('0.14'), true)
})

test("the node's version is the signed-in operator's entry of the statistics", () => {
    const statistics = {nodeStatistics: {GA: {version: '0.13.2'}, GB: null, GC: {}, GD: {version: 14}}}
    assert.equal(readNodeVersion(statistics, 'GA'), '0.13.2')
    //a node that is disconnected, that reports no version, or whose version is not text: not known
    assert.equal(readNodeVersion(statistics, 'GB'), undefined)
    assert.equal(readNodeVersion(statistics, 'GC'), undefined)
    assert.equal(readNodeVersion(statistics, 'GD'), undefined)
    //a node that is not in the statistics, and statistics that have not arrived: not known
    assert.equal(readNodeVersion(statistics, 'GE'), undefined)
    assert.equal(readNodeVersion({}, 'GA'), undefined)
    assert.equal(readNodeVersion(undefined, 'GA'), undefined)
    assert.equal(readNodeVersion(null, 'GA'), undefined)
})

test('the texts that name the lowest node version', () => {
    assert.equal(nodeTooOldNotice, 'Update the node to 0.14.0 or later to add or replace gateways: new gateways take signed requests only.')
    assert.equal(firstSetupScriptNote, 'Gateways created with this script need node 0.14.0 or later.')
    assert.equal(waitingForVersionNotice, 'Waiting for the node\'s version. Adding and replacing gateways need node 0.14.0 or later.')
})

test('on the main page an unknown version offers nothing that makes a new gateway: the page waits for it', () => {
    //statistics that have not arrived, could not be loaded, or hold no version of the node; an empty version as well
    for (const version of [undefined, null, ''])
        assert.equal(gatewayOffer(version, true), 'waiting', String(version))
})

test('on the main page a known version decides: too old, or everything offered', () => {
    for (const version of ['0.13.2', '0.9.9', 'dev'])
        assert.equal(gatewayOffer(version, true), 'tooOld', version)
    for (const version of ['0.14.0', 'v0.14.0-rc3', '0.15.1', '1.0.0'])
        assert.equal(gatewayOffer(version, true), 'offered', version)
})

test('in the first setup an unknown version offers adding, and the orchestrator\'s check decides', () => {
    for (const version of [undefined, null, ''])
        assert.equal(gatewayOffer(version, false), 'offered', String(version))
    assert.equal(gatewayOffer('0.13.2', false), 'tooOld')
    assert.equal(gatewayOffer('0.14.0', false), 'offered')
})

test('while it waits, the main page asks for the statistics again every 15 seconds', () => {
    assert.equal(versionRetryInterval, 15000)
})
