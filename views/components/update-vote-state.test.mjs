import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {computeConfigurationHashes, computeSignaturePayloadHash} from '../util/config-identity.mjs'
import {
    allSectionsDrawn,
    buildVoteBody,
    framesPanel,
    panelKindsFor,
    readCurrentApprovalState,
    readPanelView,
    readVoteChecks,
    readVotePanels,
    readVoteState,
    showsChecks
} from './update-vote-state.mjs'

const {Keypair} = createRequire(import.meta.url)('@stellar/stellar-sdk')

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

//what the page shows in a vote panel, from its own checks

const currentConfig = {nodes: {[initiator]: {}, [signer]: {}, [other]: {}}, minDate: 1}
const pendingConfig = {nodes: {[initiator]: {}, [signer]: {}, [other]: {}}, minDate: 2}
const olderConfig = {nodes: {[initiator]: {}, [signer]: {}}, minDate: 0}

function bothPanels(initiatorKey = initiator) {
    const configuration = {
        currentConfig: {config: {status: 'applied', config: currentConfig, signatures: [approved(initiator), approved(signer)]}},
        pendingConfig: {config: {status: 'voting', config: pendingConfig, signatures: [approved(initiatorKey)]}}
    }
    return readVotePanels(configuration, other)
}

const passing = {approvals: 2, majority: 2, passes: true}
const failing = {approvals: 1, majority: 2, passes: false}
const hashes = {current: 'c'.repeat(64), pending: 'd'.repeat(64)}
const lastIsCurrent = {config: currentConfig, hash: hashes.current, approvedAt: 1765880000000}
const lastIsOlder = {config: olderConfig, hash: 'e'.repeat(64), approvedAt: 1765800000000}
const checksWith = (current, lastApproved = null, own = {}) =>
    ({ready: true, hashes, current, lastApproved, approvedCurrent: false, lastAppliedApproved: null, ...own})
const noApprovalNote = 'No approval of yours among the last 500 records; the whole config is shown.'
const nodeNote = 'You have not approved the cluster\'s current config, so your node still runs the last applied config you approved.'

test('when the current config is not approved by a majority of its node set, both panels warn; the current panel keeps Approve and the update panel offers nothing', () => {
    const [current, update] = bothPanels()
    const currentView = readPanelView(current, checksWith(failing, lastIsOlder))
    assert.equal(currentView.warning, true)
    assert.deepEqual(currentView.actions, [{label: 'Approve', reject: false}])
    assert.deepEqual(update.actions.map(action => action.label), ['Approve', 'Reject'])
    const updateView = readPanelView(update, checksWith(failing, lastIsOlder))
    assert.equal(updateView.warning, true)
    assert.deepEqual(updateView.actions, [])
    //the initiator cannot withdraw from the page either while the check fails
    const [, initiatorPanel] = readVotePanels({
        currentConfig: {config: {status: 'applied', config: currentConfig, signatures: [approved(initiator), approved(signer)]}},
        pendingConfig: {config: {status: 'voting', config: pendingConfig, signatures: [approved(other)]}}
    }, other)
    assert.deepEqual(initiatorPanel.actions.map(action => action.label), ['Withdraw'])
    assert.deepEqual(readPanelView(initiatorPanel, checksWith(failing)).actions, [])
})

test('when the current config is approved by a majority, the panel offers its actions and no warning', () => {
    for (const panel of bothPanels()) {
        const view = readPanelView(panel, checksWith(passing, lastIsOlder))
        assert.equal(view.warning, false)
        assert.equal(view.actions, panel.actions)
    }
})

test('the update panel shows only "This update" when the operator last approved the current config', () => {
    const [, update] = bothPanels()
    const own = {approvedCurrent: true, lastAppliedApproved: lastIsCurrent}
    const {sections} = readPanelView(update, checksWith(passing, lastIsCurrent, own))
    assert.equal(sections.length, 1)
    assert.equal(sections[0].title, 'This update')
    assert.equal(sections[0].before, currentConfig)
    assert.equal(sections[0].after, pendingConfig)
})

test('an operator who has not approved the current config sees the update from the last applied config they approved', () => {
    const [, update] = bothPanels()
    const own = {approvedCurrent: false, lastAppliedApproved: lastIsOlder}
    const behind = readPanelView(update, checksWith(passing, lastIsOlder, own)).sections
    assert.equal(behind.length, 1)
    assert.equal(behind[0].title, 'This update, from the config your node runs')
    assert.equal(behind[0].before, olderConfig)
    assert.equal(behind[0].after, pendingConfig)
    assert.equal(behind[0].note, nodeNote)
    assert.equal(behind[0].approvedAt, lastIsOlder.approvedAt)
    assert.equal(behind[0].emptyText, 'This update does not differ from the config your node runs.')

    const none = readPanelView(update, checksWith(passing, null, {approvedCurrent: false, lastAppliedApproved: null})).sections
    assert.equal(none.length, 1)
    assert.equal(none[0].title, 'This update')
    assert.equal(none[0].before, null)
    assert.equal(none[0].after, pendingConfig)
    assert.equal(none[0].note, noApprovalNote)
})

test('an operator who approved the current config sees the update from it, even when their last approval is a proposal that never landed', () => {
    const [, update] = bothPanels()
    const neverLanded = {config: olderConfig, hash: 'e'.repeat(64), approvedAt: 1765890000000}
    const {sections} = readPanelView(update, checksWith(passing, neverLanded, {approvedCurrent: true, lastAppliedApproved: lastIsCurrent}))
    assert.equal(sections.length, 1)
    assert.equal(sections[0].title, 'This update')
    assert.equal(sections[0].before, currentConfig)
    assert.equal(sections[0].note, null)
})

test('the current-config panel shows the change from the config the operator approved last, or the whole config with the reason', () => {
    const [current] = bothPanels()
    const {sections} = readPanelView(current, checksWith(passing, lastIsOlder))
    assert.equal(sections.length, 1)
    assert.equal(sections[0].title, 'Changes since the config you last approved')
    assert.equal(sections[0].before, olderConfig)
    assert.equal(sections[0].after, currentConfig)
    assert.equal(sections[0].note, null)
    assert.equal(sections[0].approvedAt, lastIsOlder.approvedAt)
    assert.equal(sections[0].emptyText, 'The current config does not differ from the config you approved last.')

    const whole = readPanelView(current, checksWith(passing, null)).sections
    assert.equal(whole.length, 1)
    assert.equal(whole[0].before, null)
    assert.equal(whole[0].after, currentConfig)
    assert.equal(whole[0].note, noApprovalNote)
})

test('the panel says how many valid approvals the current config has in its own node set', () => {
    const [current] = bothPanels()
    assert.equal(readPanelView(current, checksWith(passing)).approvalText,
        'Valid approvals of the current config: 2; a majority of its node set is 2.')
    assert.equal(readPanelView(current, checksWith(failing)).approvalText,
        'Valid approvals of the current config: 1; a majority of its node set is 2.')
})

//the checks of one copy of the configuration

function verify(pubkey, payloadHashHex, signatureHex) {
    try {
        return Keypair.fromPublicKey(pubkey).verify(Buffer.from(payloadHashHex, 'hex'), Buffer.from(signatureHex, 'hex'))
    } catch (e) {
        return false
    }
}

async function sign(kp, config, nonce, rejected = false) {
    const payloadHash = await computeSignaturePayloadHash(config, kp.publicKey(), nonce, rejected)
    return {pubkey: kp.publicKey(), signature: Buffer.from(kp.sign(Buffer.from(payloadHash, 'hex'))).toString('hex'), nonce, rejected}
}

function realConfig(members, minDate) {
    return {minDate, nodes: Object.fromEntries(members.map(kp => [kp.publicKey(), {pubkey: kp.publicKey()}]))}
}

test('an operator who approved the open update gets the change since the current config, never from the update itself', async () => {
    const operator = Keypair.random()
    const members = [operator, Keypair.random(), Keypair.random()]
    const current = realConfig(members, 1)
    const pending = realConfig(members, 2)
    const currentSignatures = [await sign(members[1], current, 100), await sign(operator, current, 200)]
    const pendingSignatures = [await sign(members[1], pending, 300), await sign(operator, pending, 400)]
    const configuration = {
        currentConfig: {config: {status: 'applied', config: current, signatures: currentSignatures}},
        pendingConfig: {config: {status: 'voting', config: pending, signatures: pendingSignatures}}
    }
    const records = [
        {config: pending, signatures: pendingSignatures, status: 'voting'},
        {config: current, signatures: currentSignatures, status: 'applied'}
    ]
    const copyHashes = await computeConfigurationHashes(configuration)
    const checks = await readVoteChecks(configuration, operator.publicKey(), copyHashes, records, verify)
    assert.equal(checks.current.passes, true)
    assert.equal(checks.lastApproved.hash, copyHashes.current)
    assert.equal(checks.lastApproved.approvedAt, 200)
    assert.equal(checks.approvedCurrent, true)

    const panels = readVotePanels(configuration, operator.publicKey())
    assert.deepEqual(panels.map(panel => panel.kind), ['update'])
    assert.deepEqual(readPanelView(panels[0], {ready: true, hashes: copyHashes, ...checks}).sections.map(section => section.title), ['This update'])
})

test('an operator who has not approved the current config sees the update from the config they approved last', async () => {
    const operator = Keypair.random()
    const members = [operator, Keypair.random(), Keypair.random()]
    const older = realConfig(members, 0)
    const current = realConfig(members, 1)
    const pending = realConfig(members, 2)
    const olderSignatures = [await sign(members[1], older, 10), await sign(operator, older, 20)]
    const currentSignatures = [await sign(members[1], current, 100), await sign(members[2], current, 200)]
    const configuration = {
        currentConfig: {config: {status: 'applied', config: current, signatures: currentSignatures}},
        pendingConfig: {config: {status: 'voting', config: pending, signatures: [await sign(members[1], pending, 300)]}}
    }
    const records = [
        {config: pending, signatures: configuration.pendingConfig.config.signatures, status: 'voting'},
        {config: current, signatures: currentSignatures, status: 'applied'},
        {config: older, signatures: olderSignatures, status: 'replaced'}
    ]
    const copyHashes = await computeConfigurationHashes(configuration)
    const checks = await readVoteChecks(configuration, operator.publicKey(), copyHashes, records, verify)
    assert.equal(checks.lastApproved.config, older)
    assert.equal(checks.approvedCurrent, false)
    assert.equal(checks.lastAppliedApproved.config, older)

    const panels = readVotePanels(configuration, operator.publicKey())
    assert.deepEqual(panels.map(panel => panel.kind), ['current', 'update'])
    const view = readPanelView(panels[1], {ready: true, hashes: copyHashes, ...checks})
    assert.deepEqual(view.sections.map(section => section.title), ['This update, from the config your node runs'])
    assert.equal(view.sections[0].before, older)
    assert.equal(view.sections[0].after, pending)
    assert.equal(readPanelView(panels[0], {ready: true, hashes: copyHashes, ...checks}).sections[0].before, older)
})

test('with no update open for votes, the current config is the one passed over for the last approval', async () => {
    const operator = Keypair.random()
    const members = [operator, Keypair.random(), Keypair.random()]
    const older = realConfig(members, 0)
    const current = realConfig(members, 1)
    const configuration = {
        currentConfig: {config: {status: 'applied', config: current, signatures: [await sign(members[1], current, 100), await sign(members[2], current, 200)]}},
        pendingConfig: null
    }
    const records = [
        {config: current, signatures: [await sign(operator, current, 900)], status: 'applied'},
        {config: older, signatures: [await sign(operator, older, 50)], status: 'replaced'}
    ]
    const copyHashes = await computeConfigurationHashes(configuration)
    const checks = await readVoteChecks(configuration, operator.publicKey(), copyHashes, records, verify)
    assert.equal(checks.lastApproved.config, older)
})

test('a current config without a majority of valid approvals fails the check: the current panel warns and keeps Approve, the update panel warns and offers nothing', async () => {
    const operator = Keypair.random()
    const members = [operator, Keypair.random(), Keypair.random()]
    const real = realConfig(members, 1)
    const realSignatures = [await sign(members[1], real, 100), await sign(members[2], real, 200)]
    const otherConfig = {...realConfig(members, 1), network: 'other'}
    const pending = realConfig(members, 2)
    const configuration = {
        //the approvals of another config, and one of a key the config does not list
        currentConfig: {config: {status: 'applied', config: otherConfig, signatures: [...realSignatures, await sign(Keypair.random(), otherConfig, 300)]}},
        pendingConfig: {config: {status: 'voting', config: pending, signatures: [await sign(members[1], pending, 400)]}}
    }
    const records = [{config: real, signatures: [...realSignatures, await sign(operator, real, 50)], status: 'replaced'}]
    const copyHashes = await computeConfigurationHashes(configuration)
    const checks = await readVoteChecks(configuration, operator.publicKey(), copyHashes, records, verify)
    assert.deepEqual(checks.current, {approvals: 0, majority: 2, passes: false})
    assert.equal(checks.lastApproved.config, real)

    const [currentPanel, updatePanel] = readVotePanels(configuration, operator.publicKey())
    const currentView = readPanelView(currentPanel, {ready: true, hashes: copyHashes, ...checks})
    assert.equal(currentView.warning, true)
    assert.deepEqual(currentView.actions, [{label: 'Approve', reject: false}])
    //the change is drawn from the config the operator approved, so the content of the current config shows
    assert.equal(currentView.sections[0].before, real)
    assert.equal(currentView.sections[0].after, otherConfig)
    const updateView = readPanelView(updatePanel, {ready: true, hashes: copyHashes, ...checks})
    assert.equal(updateView.warning, true)
    assert.deepEqual(updateView.actions, [])
})

test('only the pending update section offers checks and votes on the update; the banner offers them on the current config', () => {
    assert.deepEqual(panelKindsFor('banner'), ['current', 'update'])
    assert.deepEqual(panelKindsFor('section'), ['update'])
    assert.equal(showsChecks('banner', 'current'), true)
    assert.equal(showsChecks('banner', 'update'), false)
    assert.equal(showsChecks('section', 'update'), true)
    assert.equal(showsChecks('section', 'current'), false)
})

test('the banner frames its panels; the pending update section draws the update without a frame or a title of its own', () => {
    assert.equal(framesPanel('banner'), true)
    assert.equal(framesPanel('section'), false)
})

test('a section counts as drawn only under its own title, so a renamed section hides the actions until its diff is drawn', () => {
    const renamed = [{title: 'This update'}]
    assert.equal(allSectionsDrawn(renamed, {'This update, from the config you approved last': true}), false)
    assert.equal(allSectionsDrawn(renamed, {'This update': true}), true)
    assert.equal(allSectionsDrawn(renamed, {'This update': false}), false)
    assert.equal(allSectionsDrawn([{title: 'a'}, {title: 'b'}], {a: true}), false)
    assert.equal(allSectionsDrawn([], {}), true)
})

test('an operator who approved the current config and then a proposal that was rejected sees the update from the current config', async () => {
    const operator = Keypair.random()
    const members = [operator, Keypair.random(), Keypair.random()]
    const current = realConfig(members, 1)
    const rejected = realConfig(members, 2)
    const pending = realConfig(members, 3)
    const currentSignatures = [await sign(members[1], current, 100), await sign(operator, current, 110)]
    const rejectedSignatures = [await sign(operator, rejected, 150)]
    const configuration = {
        currentConfig: {config: {status: 'applied', config: current, signatures: currentSignatures}},
        pendingConfig: {config: {status: 'voting', config: pending, signatures: [await sign(members[1], pending, 300)]}}
    }
    const records = [
        {config: pending, signatures: configuration.pendingConfig.config.signatures, status: 'voting'},
        {config: rejected, signatures: rejectedSignatures, status: 'rejected'},
        {config: current, signatures: currentSignatures, status: 'applied'}
    ]
    const copyHashes = await computeConfigurationHashes(configuration)
    const checks = await readVoteChecks(configuration, operator.publicKey(), copyHashes, records, verify)
    assert.equal(checks.lastApproved.config, rejected)
    assert.equal(checks.approvedCurrent, true)
    assert.equal(checks.lastAppliedApproved.config, current)

    const panels = readVotePanels(configuration, operator.publicKey())
    assert.deepEqual(panels.map(panel => panel.kind), ['update'])
    const view = readPanelView(panels[0], {ready: true, hashes: copyHashes, ...checks})
    assert.deepEqual(view.sections.map(section => section.title), ['This update'])
    assert.equal(view.sections[0].before, current)
    assert.equal(view.sections[0].note, null)
})
