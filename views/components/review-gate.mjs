import {toSortedJson} from '../util/sorted-json.mjs'

/**
 * The copy the page keeps: the old object when the new answer holds the same content, so nothing that reads it is redrawn
 * @param {?object} oldCopy - the copy the page holds
 * @param {object} nextCopy - a new GET /config answer
 * @return {object}
 */
export function replaceCopy(oldCopy, nextCopy) {
    if (oldCopy && toSortedJson(oldCopy) === toSortedJson(nextCopy))
        return oldCopy
    return nextCopy
}

/**
 * The envelope a panel kind stands for in the page's copy; the vote panel, the file dialog and "Pending updates" all read it here
 * @param {?object} copy - the page's copy of the configuration
 * @param {'current'|'update'} kind - the panel kind
 * @return {?object}
 */
export function configOf(copy, kind) {
    return kind === 'current' ? copy?.currentConfig?.config : copy?.pendingConfig?.config
}

/**
 * The gate of one panel kind: the hash the operator was shown, the newest hash the copy holds, and what to tell them
 * @type {{shownHash: ?string, latestHash: ?string, notice: ?string}}
 */
export const initialGateState = {shownHash: null, latestHash: null, notice: null}

/**
 * The gate after a new copy was checked
 * @param {{shownHash: ?string, latestHash: ?string, notice: ?string}} state - the gate of one panel kind
 * @param {?string} hash - the page's hash of this kind's config in the new copy; null when the copy holds none
 * @return {{shownHash: ?string, latestHash: ?string, notice: ?string}}
 */
export function nextGateState(state, hash) {
    if (state.shownHash === null)
        return hash === null ? state : {shownHash: hash, latestHash: hash, notice: null}
    if (hash === null)
        return state.notice === 'gone' ? state : {shownHash: state.shownHash, latestHash: null, notice: 'gone'}
    if (state.notice === null && hash === state.shownHash)
        return state
    if (state.notice === 'changed' && hash === state.latestHash)
        return state
    return {shownHash: state.shownHash, latestHash: hash, notice: 'changed'}
}

/**
 * The gate once the operator asked to see the newest proposal
 * @param {{shownHash: ?string, latestHash: ?string, notice: ?string}} state - the gate of one panel kind
 * @return {{shownHash: ?string, latestHash: ?string, notice: ?string}}
 */
export function showLatest(state) {
    return {shownHash: state.latestHash, latestHash: state.latestHash, notice: null}
}

/**
 * Whether a vote may be signed: no notice stands and the copy holds the config whose hash is shown
 * @param {{shownHash: ?string, latestHash: ?string, notice: ?string}} state - the gate of one panel kind
 * @param {?string} copyHash - the hash of this kind's config in the page's copy now
 * @return {boolean}
 */
export function canVote(state, copyHash) {
    return state.notice === null && state.shownHash !== null && state.shownHash === copyHash
}

/**
 * The gate of a panel kind after a new copy was checked. The current-config panel is gated only while it is drawn: when it
 * goes away (as after the operator's own approval) its gate starts again, and a later panel is drawn at once. A proposal
 * that leaves the copy keeps its gate, so the panel can say so
 * @param {'current'|'update'} kind - the panel kind
 * @param {{shownHash: ?string, latestHash: ?string, notice: ?string}} state - the gate of this kind
 * @param {?string} hash - the page's hash of this kind's config in the new copy
 * @param {boolean} hasPanel - whether the copy gives a panel of this kind
 * @return {{shownHash: ?string, latestHash: ?string, notice: ?string}}
 */
export function nextPanelGate(kind, state, hash, hasPanel) {
    if (kind === 'current') {
        if (!hasPanel)
            return state.shownHash === null && state.latestHash === null && state.notice === null ? state : initialGateState
        return nextGateState(state, hash)
    }
    return nextGateState(state, hasPanel ? hash : null)
}

/**
 * Whether the checks of an earlier copy still stand for a new copy: the page's hashes are the same, so only signatures or
 * statuses changed, and the panel stays drawn while the new checks run
 * @param {?{hashes: {current: ?string, pending: ?string}}} done - the last completed checks
 * @param {?{current: ?string, pending: ?string}} hashes - the hashes of the new copy
 * @return {boolean}
 */
export function keepsChecks(done, hashes) {
    return !!done && !!hashes && done.hashes.current === hashes.current && done.hashes.pending === hashes.pending
}
