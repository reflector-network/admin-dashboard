import React, {useCallback, useEffect, useState} from 'react'
import {AccountAddress, Button, CodeBlock, UtcTimestamp} from '@stellar-expert/ui-framework'
import {getConfigHistory, getTx} from '../../api/interface'
import invocationFormatter from '../util/invocation-formatter'
import {findConfigBefore} from '../util/config-history.mjs'
import ConfigLayout from '../server-config/config-layout'
import TabularDataView from './tabular-data-view'
import ConfigFiltersView from './config-filter-view'
import DialogView from './dialog-view'
import ConfigDiffView from './config-diff-view'

export default function ConfigurationHistoryView() {
    const [history, setHistory] = useState()
    const [filters, setFilters] = useState({})
    const [isLoading, setIsLoading] = useState(false)
    const [config, setConfig] = useState()
    const [isOpen, setIsOpen] = useState(false)
    const [diffEntry, setDiffEntry] = useState(null)
    const readonlyConfigProperties = invocationFormatter(config || {}, 1)

    const updateConfigHistory = useCallback((page = 1, numberRows = 20) => {
        const params = {
            pageSize: numberRows,
            page
        }
        if (filters.status) {
            params.status = filters.status
        }

        setIsLoading(true)
        getConfigHistory(params)
            .then(res => {
                if (res.error)
                    throw new Error(res.error)
                setHistory(res)
            })
            .catch(error => {
                notify({type: 'error', message: error?.message || 'Failed to load configuration changes history'})
                setHistory(null)
            })
            .finally(() => setIsLoading(false))
    }, [filters])

    useEffect(() => updateConfigHistory(), [updateConfigHistory])

    const toggleShowConfig = useCallback(() => setIsOpen(prev => !prev), [])

    const showConfig = useCallback(e => {
        const id = e.target.dataset.id
        if (!id)
            return
        setConfig(history.filter(config => config.id === id)[0])
        toggleShowConfig()
    }, [history, toggleShowConfig])

    const showDiff = useCallback(e => {
        const id = e.target.dataset.id
        if (id)
            setDiffEntry(history.find(config => config.id === id) || null)
    }, [history])

    const closeDiff = useCallback(() => setDiffEntry(null), [])

    if (history === undefined)
        return <div className="loader"/>

    return <ConfigLayout title="Configuration history">
        {history ?
            <>
                <ConfigFiltersView filters={filters} updateFilters={setFilters}/>
                <TabularDataView dataList={history} updateList={updateConfigHistory} isLoading={isLoading}>
                    <table className="table space">
                        <thead>
                        <tr>
                            <th>Status</th>
                            <th>Signatures</th>
                            <th>Description</th>
                            <th/>
                        </tr>
                        </thead>
                        <tbody className="condensed">
                        {history.map(config => {
                            const nodeDomains = Object.values(config.config.nodes).reduce((prev, curr) => {
                                prev[curr.pubkey] = curr.domain
                                return prev
                            }, {})
                            const signatures = config.signatures.map(signature => <div key={signature.pubkey}>
                                {nodeDomains[signature.pubkey] ?
                                    <span title={signature.pubkey}>{nodeDomains[signature.pubkey]}</span> :
                                    <AccountAddress account={signature.pubkey} char={16}/>}
                            </div>)
                            return <tr key={config.id}>
                                <td data-header="Status: ">
                                    {config.status === 'replaced' ? 'applied' : config.status}
                                    <div className="dimmed text-tiny">
                                        {(config.status !== 'pending' && config.txhash) ?
                                            <TxLinkView config={config}/> :
                                            <UtcTimestamp date={config.expirationDate}/>}
                                    </div>
                                </td>
                                <td data-header="Signatures: ">{signatures}</td>
                                <td className="word-break" data-header="Description: ">{config.description || 'no desc'}</td>
                                <td className="collapsing"><a className="icon-info text-tiny" data-id={config.id} onClick={showConfig}/>
                                    &nbsp;<a className="text-tiny" data-id={config.id} onClick={showDiff}>Diff</a>
                                </td>
                            </tr>
                        })}
                        </tbody>
                    </table>
                </TabularDataView>
            </> :
            <div className="text-center double-space dimmed text-small">(no config changes yet)</div>}
        <DialogView dialogOpen={isOpen}>
            {!!config && <div>
                <h3>Quorum configuration file</h3>
                <hr className="flare"/>
                <div className="space">
                    <CodeBlock className="result" style={{height: '50vh'}} lang="js">{readonlyConfigProperties}</CodeBlock>
                </div>
            </div>}
            <div className="row space">
                <div className="column column-25 column-offset-75">
                    <Button block onClick={toggleShowConfig}>Close</Button>
                </div>
            </div>
        </DialogView>
        <DialogView dialogOpen={!!diffEntry}>
            {!!diffEntry && <HistoryDiffView key={diffEntry.id} entry={diffEntry}/>}
            <div className="row space">
                <div className="column column-25 column-offset-75">
                    <Button block onClick={closeDiff}>Close</Button>
                </div>
            </div>
        </DialogView>
    </ConfigLayout>
}

const historyPageSize = 100
const maxHistoryPages = 20

/**
 * What a history entry changed: the difference from the config that was current just before it. The earlier config is
 * looked up in the whole history, whatever the list's filter, one page after another
 * @param {{id: string, config: {}}} entry - history entry
 * @return {JSX.Element}
 */
function HistoryDiffView({entry}) {
    const [result, setResult] = useState(null)

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            let entries = []
            for (let page = 1; page <= maxHistoryPages; page++) {
                const res = await getConfigHistory({page, pageSize: historyPageSize})
                if (res.error)
                    throw new Error(res.error)
                entries = entries.concat(res)
                const found = findConfigBefore(entries, entry.id, res.length < historyPageSize)
                if (found.state !== 'more')
                    return found
            }
            return {state: 'far'}
        })()
            .then(found => !cancelled && setResult(found))
            .catch(e => !cancelled && setResult({state: 'error', message: e?.message || String(e)}))
        return () => {
            cancelled = true
        }
    }, [entry.id])

    let body
    if (!result) {
        body = <div className="dimmed text-small">Loading…</div>
    } else if (result.state === 'found') {
        body = <ConfigDiffView before={result.before.config} after={entry.config} emptyText="This entry does not differ from the config before it."/>
    } else if (result.state === 'none') {
        body = <ConfigDiffView before={null} after={entry.config} note="This is the first config in the history; every line shows as added."/>
    } else if (result.state === 'missing') {
        body = <div className="dimmed text-small">This entry is no longer in the history.</div>
    } else if (result.state === 'far') {
        body = <div className="dimmed text-small">The config before this entry is too far back in the history to show.</div>
    } else {
        body = <div className="color-danger text-small">{result.message}</div>
    }
    return <div>
        <h3>Changes of this entry</h3>
        <hr className="flare"/>
        {body}
    </div>
}

function TxLinkView({config}) {
    const txLink = `${explorerFrontendOrigin}/explorer/${config.config.network}/tx/${config.txhash}`
    const [timestamp, setTimestamp] = useState(0)

    useEffect(() => {
        getTx(config.txhash)
            .then(tx => setTimestamp(tx.created_at))
            .catch(error => console.error(error))
    }, [config])

    if (!timestamp)
        return <UtcTimestamp date={config.expirationDate}/>

    return <a href={txLink} target="_blank" rel="noreferrer">
        <UtcTimestamp date={timestamp}/>
    </a>
}