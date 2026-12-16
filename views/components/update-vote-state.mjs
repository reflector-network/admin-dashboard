import {checkApprovals, findLastApprovedConfig} from '../util/config-identity.mjs'

const openStatuses = {
    voting: 'Waiting for votes',
    pending: 'Approved, waiting for its switch time'
}

const withdrawWarning = 'Withdrawing rejects this update for the whole cluster. It cannot be undone; the change has to be proposed again.'

/**
 * What the current key can do about the update that is open for votes. A vote can change for as long as the update is
 * voting or waiting for its switch time; the initiator's rejection withdraws the update, which the orchestrator then
 * rejects outright
 * @param {{pendingConfig: {config: {status: string, signatures: {pubkey: string, rejected: boolean}[]}}}} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @return {{update: object, statusText: string, ownVote: ?string, isInitiator: boolean, actions: {label: string, reject: boolean, confirm: ?string}[]}|null}
 */
export function readVoteState(configuration, publicKey) {
    const update = configuration?.pendingConfig?.config
    if (!update || !openStatuses[update.status])
        return null
    const signatures = update.signatures || []
    const own = signatures.find(signature => signature.pubkey === publicKey)
    const ownVote = own ? (own.rejected ? 'rejected' : 'approved') : null
    const isInitiator = signatures[0]?.pubkey === publicKey
    let actions
    if (isInitiator)
        actions = [{label: 'Withdraw', reject: true, confirm: withdrawWarning}]
    else if (ownVote === 'approved')
        actions = [{label: 'Change to reject', reject: true}]
    else if (ownVote === 'rejected')
        actions = [{label: 'Change to approve', reject: false}]
    else
        actions = [{label: 'Approve', reject: false}, {label: 'Reject', reject: true}]
    return {update, statusText: openStatuses[update.status], ownVote, isInitiator, actions}
}

/**
 * What the current key can do about the config the cluster already applied: a node takes a config only together with its
 * own operator's approval, so an operator whose approval is missing (or who rejected it while it was open) can give it
 * @param {{currentConfig: {config: {config: {nodes: object}, signatures: {pubkey: string, rejected: boolean}[]}}}} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @return {{update: object, statusText: string, ownVote: ?string, isInitiator: boolean, actions: {label: string, reject: boolean}[]}|null}
 */
export function readCurrentApprovalState(configuration, publicKey) {
    const update = configuration?.currentConfig?.config
    if (!update || !publicKey)
        return null
    const nodes = update.config?.nodes
    if (!nodes || !Object.prototype.hasOwnProperty.call(nodes, publicKey))
        return null
    const own = (update.signatures || []).find(signature => signature.pubkey === publicKey)
    if (own && !own.rejected)
        return null
    return {
        update,
        statusText: 'Your approval is missing from the current config. A node takes a config only with its operator\'s approval.',
        ownVote: own ? 'rejected' : null,
        isInitiator: false,
        actions: [{label: 'Approve', reject: false}]
    }
}

/**
 * The body of a vote for POST /config. The id names the config the operator saw, so the orchestrator can refuse a vote
 * for a config that was replaced since. An approval of the applied config carries only what identifies it
 * @param {{kind: string, update: object}} panel - a panel from readVotePanels
 * @param {object} signature - the operator's new signature
 * @return {object}
 */
export function buildVoteBody(panel, signature) {
    const envelope = panel.update
    let body
    if (panel.kind === 'current') {
        const {config, timestamp, expirationDate, id} = envelope
        body = {config, timestamp, expirationDate, signatures: [signature], id}
    } else {
        body = {...envelope, signatures: [signature]}
        delete body.initiator
        delete body.status
    }
    for (const key of Object.keys(body)) {
        if (body[key] === undefined)
            delete body[key]
    }
    return body
}

/**
 * The vote panels to draw, in order: the current config when the key's approval is missing, then the update open for votes.
 * Each panel carries the current config, which is the "before" of an update
 * @param {object} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @return {object[]}
 */
export function readVotePanels(configuration, publicKey) {
    const panels = []
    const currentConfig = configuration?.currentConfig?.config?.config ?? null
    const current = readCurrentApprovalState(configuration, publicKey)
    if (current)
        panels.push({...current, kind: 'current', title: 'Current cluster configuration needs your approval', currentConfig})
    const update = readVoteState(configuration, publicKey)
    if (update)
        panels.push({...update, kind: 'update', title: 'Node configuration update request', currentConfig})
    return panels
}

const noApprovalNote = 'No approval of yours among the last 500 records; the whole config is shown.'

function describeApprovals({approvals, majority}) {
    return `Valid approvals of the current config: ${approvals}; a majority of its node set is ${majority}.`
}

/**
 * What a vote panel shows, from the page's own checks of the copy it was built from. When the current config is not
 * approved by a majority of its node set, both panels warn. The current-config panel keeps Approve: after a node set
 * change the current config is approved from this panel. The update panel offers no action, as every action on it signs
 * a vote
 * @param {{kind: string, update: {config: {}}, currentConfig: {}, actions: object[]}} panel - a panel from readVotePanels
 * @param {{hashes: {current: ?string}, current: {passes: boolean}, lastApproved: ?{config: {}, hash: string, approvedAt: number}}} checks - from useVoteChecks, once ready
 * @return {{warning: boolean, actions: object[], approvalText: string, sections: {title: string, before: ?{}, after: {}, note: ?string, approvedAt: ?number, emptyText: ?string}[]}}
 */
export function readPanelView(panel, checks) {
    const current = panel.currentConfig
    const {lastApproved} = checks
    const emptyText = 'The current config does not differ from the config you approved last.'
    const sinceLastApproval = title => ({
        title,
        emptyText,
        before: lastApproved?.config ?? null,
        after: current,
        note: lastApproved ? null : noApprovalNote,
        approvedAt: lastApproved?.approvedAt ?? null
    })
    let sections
    if (panel.kind === 'current') {
        sections = [sinceLastApproval('Changes since the config you last approved')]
    } else {
        sections = [{title: 'This update', before: current, after: panel.update.config, note: null, approvedAt: null}]
        if (lastApproved?.hash !== checks.hashes.current)
            sections.push(sinceLastApproval('Since your last approval'))
    }
    const warning = checks.current.passes !== true
    return {
        warning,
        actions: warning && panel.kind === 'update' ? [] : panel.actions,
        approvalText: describeApprovals(checks.current),
        sections
    }
}

/**
 * The page's checks of one copy of the configuration: the current config's approvals in its own node set, and the
 * config the key approved last. That one is never the config a panel asks to sign: the update's when one is open for
 * votes, else the current config
 * @param {object} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @param {{current: ?string, pending: ?string}} hashes - the page's own hashes of the copy
 * @param {object[]} records - the config history, newest first
 * @param {function(string, string, string): boolean} verify - (pubkey, payload hash hex, signature hex)
 * @return {Promise<{current: object, lastApproved: ?object}>}
 */
export async function readVoteChecks(configuration, publicKey, hashes, records, verify) {
    const envelope = configuration?.currentConfig?.config
    const current = await checkApprovals(envelope?.config, envelope?.signatures, verify)
    const excludeHash = readVoteState(configuration, publicKey) ? hashes.pending : hashes.current
    const lastApproved = await findLastApprovedConfig(records, publicKey, excludeHash, verify)
    return {current, lastApproved}
}
