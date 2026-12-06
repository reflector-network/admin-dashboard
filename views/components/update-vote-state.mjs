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
 * The vote panels to draw, in order: the current config when the key's approval is missing, then the update open for votes
 * @param {object} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @return {object[]}
 */
export function readVotePanels(configuration, publicKey) {
    const panels = []
    const current = readCurrentApprovalState(configuration, publicKey)
    if (current)
        panels.push({...current, kind: 'current', title: 'Current cluster configuration needs your approval'})
    const update = readVoteState(configuration, publicKey)
    if (update)
        panels.push({...update, kind: 'update', title: 'Node configuration update request'})
    return panels
}
