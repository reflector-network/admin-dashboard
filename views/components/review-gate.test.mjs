import {test} from 'node:test'
import assert from 'node:assert/strict'
import {canVote, configOf, keepsChecks, nextGateState, nextPanelGate, replaceCopy, showLatest} from './review-gate.mjs'

const start = {shownHash: null, latestHash: null, notice: null}

function copy(signatures = [], status = 'voting') {
    return {
        currentConfig: {config: {config: {network: 'pubnet'}, signatures: []}},
        pendingConfig: {config: {config: {network: 'testnet'}, status, signatures}}
    }
}

test('replaceCopy keeps the old object for an equal answer', () => {
    const old = copy([{pubkey: 'GA', rejected: false}])
    const same = JSON.parse(JSON.stringify(old))
    assert.equal(replaceCopy(old, same), old)
})

test('replaceCopy takes the new answer for another signature or status', () => {
    const old = copy([{pubkey: 'GA', rejected: false}])
    const signed = copy([{pubkey: 'GA', rejected: false}, {pubkey: 'GB', rejected: false}])
    const statused = copy([{pubkey: 'GA', rejected: false}], 'pending')
    assert.equal(replaceCopy(old, signed), signed)
    assert.equal(replaceCopy(old, statused), statused)
})

test('replaceCopy takes the first answer when there is no copy yet', () => {
    const first = copy()
    assert.equal(replaceCopy(undefined, first), first)
})

test('the first proposal on an open page is shown at once', () => {
    const state = nextGateState(start, 'h1')
    assert.deepEqual(state, {shownHash: 'h1', latestHash: 'h1', notice: null})
    assert.equal(canVote(state, 'h1'), true)
})

test('no hash and nothing shown keeps the state', () => {
    assert.equal(nextGateState(start, null), start)
})

test('a refresh with the same hash gives the same state object', () => {
    const state = nextGateState(start, 'h1')
    assert.equal(nextGateState(state, 'h1'), state)
})

test('another hash turns canVote off until showLatest, then the shown hash is the new one', () => {
    const shown = nextGateState(start, 'h1')
    const changed = nextGateState(shown, 'h2')
    assert.deepEqual(changed, {shownHash: 'h1', latestHash: 'h2', notice: 'changed'})
    assert.equal(canVote(changed, 'h2'), false)
    assert.equal(canVote(changed, 'h1'), false)
    assert.equal(nextGateState(changed, 'h2'), changed)
    const latest = showLatest(changed)
    assert.deepEqual(latest, {shownHash: 'h2', latestHash: 'h2', notice: null})
    assert.equal(canVote(latest, 'h2'), true)
})

test('a proposal that leaves the copy turns canVote off with the gone notice', () => {
    const shown = nextGateState(start, 'h1')
    const gone = nextGateState(shown, null)
    assert.deepEqual(gone, {shownHash: 'h1', latestHash: null, notice: 'gone'})
    assert.equal(canVote(gone, null), false)
    assert.equal(canVote(gone, 'h1'), false)
    assert.equal(nextGateState(gone, null), gone)
    assert.deepEqual(showLatest(gone), start)
})

test('a withdrawn proposal followed by another one asks for a new look', () => {
    const gone = nextGateState(nextGateState(start, 'h1'), null)
    const next = nextGateState(gone, 'h2')
    assert.equal(next.notice, 'changed')
    assert.equal(showLatest(next).shownHash, 'h2')
})

test('the current kind keeps its state when the own approval only hides the panel', () => {
    //the hash of the current config does not change when the operator approves it
    const shown = nextGateState(start, 'c1')
    assert.equal(nextGateState(shown, 'c1'), shown)
    assert.equal(canVote(shown, 'c1'), true)
})

test('canVote is false when the copy no longer holds the shown hash', () => {
    const shown = nextGateState(start, 'h1')
    assert.equal(canVote(shown, 'h2'), false)
    assert.equal(canVote(shown, null), false)
    assert.equal(canVote(start, null), false)
})

test('configOf gives the same object to the panel, the dialog and Pending updates', () => {
    const page = copy()
    assert.equal(configOf(page, 'update'), page.pendingConfig.config)
    assert.equal(configOf(page, 'current'), page.currentConfig.config)
    assert.equal(configOf(page, 'update'), configOf(page, 'update'))
    assert.equal(configOf(page, 'update'), configOf(page, 'update'))
    assert.equal(configOf({}, 'update'), undefined)
    assert.equal(configOf(undefined, 'current'), undefined)
})

test('the current gate starts again when its panel goes away, and a later panel is drawn at once', () => {
    const shown = nextPanelGate('current', start, 'c1', true)
    assert.deepEqual(shown, {shownHash: 'c1', latestHash: 'c1', notice: null})
    const away = nextPanelGate('current', shown, 'c2', false)
    assert.deepEqual(away, start)
    assert.equal(nextPanelGate('current', away, 'c2', false), away)
    const again = nextPanelGate('current', away, 'c2', true)
    assert.deepEqual(again, {shownHash: 'c2', latestHash: 'c2', notice: null})
    assert.equal(canVote(again, 'c2'), true)
})

test('a current panel that changes while shown gives the changed notice', () => {
    const shown = nextPanelGate('current', start, 'c1', true)
    const changed = nextPanelGate('current', shown, 'c2', true)
    assert.deepEqual(changed, {shownHash: 'c1', latestHash: 'c2', notice: 'changed'})
})

test('the update gate says gone when its panel leaves the copy', () => {
    const shown = nextPanelGate('update', start, 'h1', true)
    assert.equal(nextPanelGate('update', shown, 'h1', true), shown)
    assert.equal(nextPanelGate('update', shown, 'h1', false).notice, 'gone')
    assert.equal(nextPanelGate('update', start, 'h1', false), start)
})

test('checks of an earlier copy stand only for the same page hashes', () => {
    const done = {hashes: {current: 'c1', pending: 'p1'}}
    assert.equal(keepsChecks(done, {current: 'c1', pending: 'p1'}), true)
    assert.equal(keepsChecks(done, {current: 'c1', pending: 'p2'}), false)
    assert.equal(keepsChecks(done, {current: 'c2', pending: 'p1'}), false)
    assert.equal(keepsChecks(done, null), false)
    assert.equal(keepsChecks(null, {current: 'c1', pending: 'p1'}), false)
    assert.equal(keepsChecks({hashes: {current: 'c1', pending: null}}, {current: 'c1', pending: null}), true)
})
