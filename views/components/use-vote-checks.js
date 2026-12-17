import {useEffect, useRef, useState} from 'react'
import {getConfigHistory} from '../../api/interface'
import {computeConfigurationHashes, readHistory} from '../util/config-identity.mjs'
import {toSortedJson} from '../util/sorted-json.mjs'
import {verifyStellarSignature} from '../util/stellar-signature'
import {readVoteChecks, readVotePanels} from './update-vote-state.mjs'
import {keepsChecks} from './review-gate.mjs'

const historyPageSize = 100
const noHashes = {current: null, pending: null}

async function fetchHistoryPage(page) {
    const res = await getConfigHistory({pageSize: historyPageSize, page})
    if (res?.error)
        throw new Error(res.error)
    return res
}

function ownEntries(envelope, publicKey) {
    return (envelope?.signatures || []).filter(signature => signature?.pubkey === publicKey)
}

/**
 * The page's own checks of the configs the vote panels ask to sign: their hashes, the current config's approvals and the
 * config the key approved last. The hashes are computed for each copy of the configuration; the history is read while a
 * vote panel is shown, again when the current config changes and when the key's own votes change, as after a vote
 * @param {object} configuration - GET /config response
 * @param {string} publicKey - the signed-in key
 * @return {{ready: boolean, settled: boolean, hashesReady: boolean, error: ?string, hashes: {current: ?string, pending: ?string},
 * current: ?object, lastApproved: ?object, approvedCurrent: boolean, lastAppliedApproved: ?object}}
 * settled once the checks of this copy are done; hashesReady once its hashes are computed. A copy with the same hashes as
 * the last completed checks (only signatures or statuses changed) keeps showing those checks, ready but not settled, until
 * its own checks land; so does a copy whose hashes are not computed yet. Until then the values are null
 */
export default function useVoteChecks(configuration, publicKey) {
    const currentEnvelope = configuration?.currentConfig?.config ?? null
    const pendingEnvelope = configuration?.pendingConfig?.config ?? null
    //a copy is named by its envelopes and the key; the orchestrator's hash fields are not part of it
    const copyKey = toSortedJson([currentEnvelope, pendingEnvelope, publicKey || ''])
    const [state, setState] = useState({copyKey: null, hashes: null, checks: null, error: null})
    const history = useRef({key: null, records: null})
    const lastDone = useRef(null)

    useEffect(() => {
        let cancelled = false

        async function check() {
            const hashes = await computeConfigurationHashes(configuration)
            if (cancelled)
                return
            setState({copyKey, hashes, checks: null, error: null})
            if (!readVotePanels(configuration, publicKey).length)
                return
            const historyKey = toSortedJson([hashes.current, publicKey || '', ownEntries(currentEnvelope, publicKey), ownEntries(pendingEnvelope, publicKey)])
            if (history.current.key !== historyKey) {
                history.current = {key: historyKey, records: readHistory(fetchHistoryPage, historyPageSize)}
            }
            const reading = history.current
            let records
            try {
                records = await reading.records
            } catch (e) {
                //a read that failed is made again for the next copy
                if (history.current === reading) {
                    history.current = {key: null, records: null}
                }
                throw e
            }
            const checks = await readVoteChecks(configuration, publicKey, hashes, records, verifyStellarSignature)
            if (!cancelled) {
                lastDone.current = {hashes, checks}
                setState({copyKey, hashes, checks, error: null})
            }
        }

        check()
            .catch(e => {
                console.error(e)
                if (cancelled)
                    return
                setState(prev => ({
                    copyKey,
                    hashes: prev.copyKey === copyKey ? prev.hashes : null,
                    checks: null,
                    error: e?.message || String(e)
                }))
            })
        return () => {
            cancelled = true
        }
        //the copy key holds everything the checks read from these values
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [copyKey])

    const isThisCopy = state.copyKey === copyKey
    const exact = isThisCopy ? state.checks : null
    const hashesReady = isThisCopy && !!state.hashes
    const exactHashes = hashesReady ? state.hashes : null
    const error = isThisCopy ? state.error : null
    let shown = exact ? {hashes: state.hashes, checks: exact} : null
    if (!shown && error === null && lastDone.current && (!hashesReady || keepsChecks(lastDone.current, exactHashes)))
        shown = lastDone.current
    return {
        ready: !!shown,
        settled: !!exact,
        hashesReady,
        error,
        hashes: exactHashes ?? shown?.hashes ?? noHashes,
        current: shown?.checks.current ?? null,
        lastApproved: shown?.checks.lastApproved ?? null,
        approvedCurrent: shown?.checks.approvedCurrent ?? false,
        lastAppliedApproved: shown?.checks.lastAppliedApproved ?? null
    }
}
