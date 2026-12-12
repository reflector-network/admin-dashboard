import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildVoteBody, readCurrentApprovalState, readVotePanels, readVoteState} from './update-vote-state.mjs'

const initiator = 'GINITIATOR'
const signer = 'GSIGNER'
const other = 'GOTHER'

function configuration(status, signatures) {
    return {
        currentConfig: {config: {status: 'applied', signatures: [{pubkey: initiator, rejected: false}]}},
        pendingConfig: status ? {config: {status, signatures}} : null
    }
}

const approved = pubkey => ({pubkey, rejected: false})
const rejected = pubkey => ({pubkey, rejected: true})

test('with no update to vote on there is nothing to show, and the applied config is not one', () => {
    assert.equal(readVoteState(configuration(null), other), null)
    assert.equal(readVoteState({currentConfig: null, pendingConfig: null}, other), null)
    assert.equal(readVoteState(undefined, other), null)
})

test('an update that is no longer open for votes is not shown', () => {
    assert.equal(readVoteState(configuration('rejected', [approved(initiator)]), other), null)
    assert.equal(readVoteState(configuration('applied', [approved(initiator)]), other), null)
})

test('a signer who has not voted can approve or reject', () => {
    const state = readVoteState(configuration('voting', [approved(initiator)]), other)
    assert.equal(state.ownVote, null)
    assert.equal(state.isInitiator, false)
    assert.deepEqual(state.actions, [{label: 'Approve', reject: false}, {label: 'Reject', reject: true}])
})

test('a signer who approved can change to reject, while the update votes or waits for its switch time', () => {
    for (const status of ['voting', 'pending']) {
        const state = readVoteState(configuration(status, [approved(initiator), approved(signer)]), signer)
        assert.equal(state.ownVote, 'approved')
        assert.deepEqual(state.actions, [{label: 'Change to reject', reject: true}])
    }
})

test('a signer who rejected can change to approve', () => {
    const state = readVoteState(configuration('voting', [approved(initiator), rejected(signer)]), signer)
    assert.equal(state.ownVote, 'rejected')
    assert.deepEqual(state.actions, [{label: 'Change to approve', reject: false}])
})

test('the initiator can only withdraw, and is asked to confirm', () => {
    for (const status of ['voting', 'pending']) {
        const state = readVoteState(configuration(status, [approved(initiator), approved(signer)]), initiator)
        assert.equal(state.isInitiator, true)
        assert.equal(state.ownVote, 'approved')
        assert.deepEqual(state.actions, [{
            label: 'Withdraw',
            reject: true,
            confirm: 'Withdrawing rejects this update for the whole cluster. It cannot be undone; the change has to be proposed again.'
        }])
    }
})

test('the status line says what the update waits for', () => {
    assert.equal(readVoteState(configuration('voting', [approved(initiator)]), other).statusText, 'Waiting for votes')
    assert.equal(readVoteState(configuration('pending', [approved(initiator), approved(signer)]), other).statusText, 'Approved, waiting for its switch time')
})

test('the update to sign is the pending one', () => {
    const config = configuration('voting', [approved(initiator)])
    assert.equal(readVoteState(config, other).update, config.pendingConfig.config)
})

function cluster(currentSignatures, pending = null) {
    return {
        currentConfig: {config: {status: 'applied', config: {nodes: {[initiator]: {}, [signer]: {}, [other]: {}}}, signatures: currentSignatures}},
        pendingConfig: pending ? {config: pending} : null
    }
}

test('the current config asks for an approval while the operator has not approved it', () => {
    const config = cluster([approved(initiator), approved(signer)])
    const state = readCurrentApprovalState(config, other)
    assert.equal(state.update, config.currentConfig.config)
    assert.equal(state.ownVote, null)
    assert.equal(state.statusText, "Your approval is missing from the current config. A node takes a config only with its operator's approval.")
    assert.deepEqual(state.actions, [{label: 'Approve', reject: false}])
})

test('an operator who rejected the current config is offered Approve and nothing else', () => {
    const state = readCurrentApprovalState(cluster([approved(initiator), approved(signer), rejected(other)]), other)
    assert.equal(state.ownVote, 'rejected')
    assert.deepEqual(state.actions, [{label: 'Approve', reject: false}])
})

test('the current config asks for nothing once the operator approved it, or when there is nobody to ask', () => {
    assert.equal(readCurrentApprovalState(cluster([approved(initiator), approved(other)]), other), null)
    assert.equal(readCurrentApprovalState(cluster([approved(initiator)]), 'GSTRANGER'), null)
    assert.equal(readCurrentApprovalState(cluster([approved(initiator)]), ''), null)
    assert.equal(readCurrentApprovalState({currentConfig: null, pendingConfig: null}, other), null)
    assert.equal(readCurrentApprovalState(undefined, other), null)
})

test('the panel for the current config comes before the one for the update that is open for votes', () => {
    const open = {status: 'voting', signatures: [approved(initiator)]}
    const both = readVotePanels(cluster([approved(initiator), approved(signer)], open), other)
    assert.deepEqual(both.map(panel => [panel.kind, panel.title]), [
        ['current', 'Current cluster configuration needs your approval'],
        ['update', 'Node configuration update request']
    ])
    assert.deepEqual(both[0].actions, [{label: 'Approve', reject: false}])
    assert.deepEqual(both[1].actions, [{label: 'Approve', reject: false}, {label: 'Reject', reject: true}])
    assert.deepEqual(readVotePanels(cluster([approved(initiator), approved(other)], open), other).map(panel => panel.kind), ['update'])
    assert.deepEqual(readVotePanels(cluster([approved(initiator)]), other).map(panel => panel.kind), ['current'])
    assert.deepEqual(readVotePanels(cluster([approved(initiator), approved(other)]), other), [])
    assert.deepEqual(readVotePanels(undefined, other), [])
})

const newSignature = {pubkey: 'GNEW', signature: 'c2ln', rejected: false}

test('the body of an approval of the current config carries only the config, its stored timestamp and expiration date, the one new signature and the id', () => {
    const update = {
        id: 'abc', config: {nodes: {}}, timestamp: 1700000000000, expirationDate: 1800000000000,
        signatures: [approved(initiator)], txHash: 'hash', status: 'applied', initiator: 'GINIT', description: 'text'
    }
    assert.deepEqual(buildVoteBody({kind: 'current', update}, newSignature), {
        config: {nodes: {}}, timestamp: 1700000000000, expirationDate: 1800000000000, signatures: [newSignature], id: 'abc'
    })
})

test('the body of a vote on an update keeps what was posted before and now names the update by its id', () => {
    const update = {
        id: 'abc', config: {nodes: {}}, timestamp: 1, expirationDate: 2, description: 'text',
        signatures: [approved(initiator)], status: 'voting', initiator: 'GINIT'
    }
    assert.deepEqual(buildVoteBody({kind: 'update', update}, newSignature), {
        id: 'abc', config: {nodes: {}}, timestamp: 1, expirationDate: 2, description: 'text', signatures: [newSignature]
    })
})

test('a field the envelope lacks is left out', () => {
    const body = buildVoteBody({kind: 'current', update: {config: {nodes: {}}, timestamp: 1}}, newSignature)
    assert.deepEqual(Object.keys(body).sort(), ['config', 'signatures', 'timestamp'])
    const updateBody = buildVoteBody({kind: 'update', update: {config: {}, id: undefined, description: undefined}}, newSignature)
    assert.deepEqual(Object.keys(updateBody).sort(), ['config', 'signatures'])
})
