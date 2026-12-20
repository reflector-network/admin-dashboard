import {checkApprovals, findLastApprovedConfig, findOwnApproval} from '../util/config-identity.mjs'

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
//the update panel's note when the operator has not approved the current config: under the own-approval rule their node
//still runs the last config they approved that the cluster applied
const nodeNote = 'You have not approved the cluster\'s current config, so your node still runs the last applied config you approved.'
//statuses of a record that became the cluster's config
const appliedStatuses = new Set(['applied', 'replaced'])

function describeApprovals({approvals, majority}) {
    return `Valid approvals of the current config: ${approvals}; a majority of its node set is ${majority}.`
}

/**
 * The panels a place on the page shows: the banner of the dashboard holds both, the pending update section only the
 * update
 * @param {'banner'|'section'} place - where the panels are drawn
 * @return {string[]} panel kinds, in the order they are drawn
 */
export function panelKindsFor(place) {
    return place === 'section' ? ['update'] : ['current', 'update']
}

/**
 * Whether a panel at a place shows its checks, differences and actions. The update is checked and voted on only in the
 * pending update section, so no place offers a vote on a config it does not draw; the banner shows it as a summary
 * @param {'banner'|'section'} place - where the panel is drawn
 * @param {'current'|'update'} kind - panel kind
 * @return {boolean}
 */
export function showsChecks(place, kind) {
    return place === 'section' ? kind === 'update' : kind === 'current'
}

/**
 * Whether a place draws its panels in a frame with their own title: the banner does; the pending update section has
 * a title and frame of its own, so it draws the update's content only
 * @param {'banner'|'section'} place - where the panel is drawn
 * @return {boolean}
 */
export function framesPanel(place) {
    return place !== 'section'
}

/**
 * Whether every section of a panel has its difference drawn. A section counts by its own title, so a section that is
 * renamed, and drawn anew, does not inherit the drawn state of the one it replaces: the actions wait for its difference
 * @param {{title: string}[]} sections - the panel's sections
 * @param {Object<string, boolean>} drawn - title of a section to whether its difference is drawn
 * @return {boolean}
 */
export function allSectionsDrawn(sections, drawn) {
    return sections.every(section => drawn[section.title] === true)
}

/**
 * What a vote panel shows, from the page's own checks of the copy it was built from. When the current config is not
 * approved by a majority of its node set, both panels warn. The current-config panel keeps Approve: after a node set
 * change the current config is approved from this panel. The update panel offers no action, as every action on it signs
 * a vote. The update panel shows one difference: from the current config when the operator approved it; otherwise from
 * the last applied config they approved, which their node runs; from nothing when no such approval is known
 * @param {{kind: string, update: {config: {}}, currentConfig: {}, actions: object[]}} panel - a panel from readVotePanels
 * @param {{hashes: {current: ?string}, current: {passes: boolean}, lastApproved: ?{config: {}, hash: string, approvedAt: number},
 * approvedCurrent: boolean, lastAppliedApproved: ?{config: {}, hash: string, approvedAt: number}}} checks - from useVoteChecks, once ready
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
    } else if (checks.approvedCurrent) {
        sections = [{title: 'This update', before: current, after: panel.update.config, note: null, approvedAt: null}]
    } else if (checks.lastAppliedApproved) {
        //the operator's node runs the last applied config they approved, so the update is shown from there
        const {lastAppliedApproved} = checks
        sections = [{
            title: 'This update, from the config your node runs',
            before: lastAppliedApproved.config,
            after: panel.update.config,
            note: nodeNote,
            approvedAt: lastAppliedApproved.approvedAt,
            emptyText: 'This update does not differ from the config your node runs.'
        }]
    } else {
        sections = [{title: 'This update', before: null, after: panel.update.config, note: noApprovalNote, approvedAt: null}]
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
 * @return {Promise<{current: object, lastApproved: ?object, approvedCurrent: boolean, lastAppliedApproved: ?object}>}
 */
export async function readVoteChecks(configuration, publicKey, hashes, records, verify) {
    const envelope = configuration?.currentConfig?.config
    const current = await checkApprovals(envelope?.config, envelope?.signatures, verify)
    const excludeHash = readVoteState(configuration, publicKey) ? hashes.pending : hashes.current
    const lastApproved = await findLastApprovedConfig(records, publicKey, excludeHash, verify)
    //whether the key validly approved the current config, and the newest config it approved that the cluster applied
    const approvedCurrent = !!envelope && !!await findOwnApproval(envelope.config, envelope.signatures, publicKey, verify)
    const appliedRecords = (records || []).filter(record => appliedStatuses.has(record?.status))
    const lastAppliedApproved = await findLastApprovedConfig(appliedRecords, publicKey, null, verify)
    return {current, lastApproved, approvedCurrent, lastAppliedApproved}
}
