import React, {useEffect, useState} from 'react'
import {withErrorBoundary} from '@stellar-expert/ui-framework'
import {getDataFetch, resolveNodeName} from '../../api/interface'
import ConfigLayout from '../server-config/config-layout'
import {readDataFetchSections, formatTableTime, isDataFetchAnswer, gatewayLockTitles} from './data-fetch-format.mjs'

const refreshInterval = 30//30 seconds
const issueTitle = 'Slow, or a failed, skipped or late fetch in the last 10 minutes'
const noTableMessage = 'The orchestrator did not answer with a table'

const description = 'Last, median and slowest are over the fetches that succeeded in the last hour. ' +
    'Failed counts failed and skipped fetches. Late counts fetches that succeeded too slowly to reach their round. ' +
    'The table refreshes every 30 seconds.'

export default withErrorBoundary(function DataFetchView() {
    const [table, setTable] = useState()
    const [error, setError] = useState()

    useEffect(() => {
        let unmounted = false
        let stopped = false
        let pending = false
        const timer = setInterval(load, refreshInterval * 1000)

        function stop() {
            stopped = true
            clearInterval(timer)
        }

        function load() {
            //do not start another load while one is still running: a load may sign a request with the wallet or log in
            if (pending || stopped)
                return
            pending = true
            getDataFetch()
                .then(res => {
                    if (unmounted)
                        return
                    if (!isDataFetchAnswer(res))
                        throw new Error(typeof res?.error === 'string' && res.error ? res.error : noTableMessage)
                    setTable({sections: readDataFetchSections(res), time: formatTableTime(res.timestamp)})
                })
                .catch(e => {
                    if (unmounted)
                        return
                    //an expired sign-in would prompt again on every refresh, and an empty table must not read as "no problems"
                    stop()
                    setError(e?.message || 'Request failed')
                })
                .finally(() => {
                    pending = false
                })
        }

        load()
        return () => {
            unmounted = true
            stop()
        }
    }, [])

    return <ConfigLayout title="Data fetch, last hour" description={description}>
        {table?.time ? <div className="dimmed text-small">As of {table.time}</div> : null}
        <DataFetchBody sections={table?.sections} error={error}/>
    </ConfigLayout>
})

function DataFetchBody({sections, error}) {
    if (error)
        return <div className="segment error">
            <h3>Failed to load data fetch times</h3>
            <div className="space text-small">{error}</div>
        </div>
    if (!sections)
        return <div className="loader"/>
    if (!sections.length)
        return <div className="space dimmed">No node reports its data fetches yet.</div>
    return sections.map(section => <SectionTable key={section.label} section={section}/>)
}

function SectionTable({section}) {
    const {label, columns, rows, clusterMedian} = section
    return <>
        <h4>{label}</h4>
        <table className="table space">
            <thead>
                <tr>
                    <th>node</th>
                    {columns.map(column => <th key={column}>{column}</th>)}
                </tr>
            </thead>
            <tbody>
                {rows.map(row => <tr key={row.pubkey}>
                    <td>
                        {resolveNodeName(row.pubkey)}
                        {row.issue ? <i className="icon-warning color-warning" title={issueTitle}/> : null}
                    </td>
                    {row.cells.map((cell, i) => <td key={columns[i]}>
                        {cell}
                        {columns[i] === 'gateways' && row.lock ?
                            <i className={row.lock === 'closed' ? 'icon-lock' : 'icon-lock-open'} title={gatewayLockTitles[row.lock]}/> : null}
                    </td>)}
                </tr>)}
                <tr>
                    <td>cluster median</td>
                    {columns.map(column => <td key={column}>{column === 'median' ? clusterMedian : ''}</td>)}
                </tr>
            </tbody>
        </table>
    </>
}
