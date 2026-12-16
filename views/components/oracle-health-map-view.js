import React from 'react'
import {AccountAddress, formatExplorerLink, Tooltip, UtcTimestamp, withErrorBoundary} from '@stellar-expert/ui-framework'
import './oracle-health-map-view.scss'
import {shortenString} from '@stellar-expert/formatter'
import ContractType from './contract-type'
import {contractSource} from './contract-labels.mjs'
import {readContractType} from './node-statistics-format.mjs'

//the source sits right under the contract name, and keeps the space to the timeline that the heading had
const sourceLineStyle = {marginTop: '-0.3rem', lineHeight: 1.2, marginBottom: '0.9rem'}

const OracleHealthMapView = withErrorBoundary(function OracleHealthMapView({data, contracts}) {
    if (!data.timelines)
        return <div className="loader"/>

    return <div className="oracle-updates-container micro-space">
        {Object.entries(data.timelines).map(([id, timeline]) => {
            const source = contractSource(contracts, id)
            const type = readContractType(data, id)
            return <div key={id}>
                <h4 style={source ? {marginBottom: 0} : undefined}>
                    {type !== null && <><ContractType type={type}/> </>}<AccountAddress account={id} chars={8} name={false}/>
                </h4>
                {!!source && <div className="text-tiny" style={sourceLineStyle}>{source}</div>}
                <div className="oracle-health-timeline-container">
                    {Object.entries(timeline).map(([ts, update]) => (
                        <TimelineCell key={ts} ts={ts} update={update} nodes={data.nodes}/>
                    ))}
                </div>
            </div>
        })}
    </div>
})

function TimelineCell({ts, update, nodes}) {
    let tooltip
    let color = '#39d353'
    let icon = 'icon-ok'
    let opacity = 1
    let missingNodes = null
    const threshold = Math.ceil(nodes.length / 2 + 0.01)
    switch (update) {
        case -1:
            tooltip = 'Missing update'
            color = '#ff4d4f'
            icon = 'icon-warning'
            break
        case 0:
            tooltip = 'Pending'
            color = 'gray'
            icon = 'icon-clock'
            break
        case 1: //oracle doesn't have active assets
            tooltip = 'Not Required'
            color = 'lightgray'
            icon = 'icon-minus-circle'
            break
        default:
            if (update.signers && update.signers.length !== nodes.length) {
                opacity = (update.signers.length - threshold + 1) / threshold
                missingNodes = nodes.filter(node => !update.signers.includes(node.pubkey))
            }
            tooltip = <>
                <span>Updated </span>
                <a href={formatExplorerLink('tx', update?.tx || update)} target="_blank" rel="noreferrer">{shortenString(update?.tx, 10)}<i
                    className="icon-open-new-window"/></a>
            </>
    }

    return <Tooltip maxWidth="16em" trigger={
        <div className="timeline-cell condensed" style={{backgroundColor: color, opacity}}/>} desiredPlace="top" offset={{top: 8, left: 8}}>
        <div><UtcTimestamp date={ts}/></div>
        <i className={icon} style={{color}}/> {tooltip}
        {missingNodes && missingNodes.length > 0 ? <div className="missing-nodes condensed">
            <span className="dimmed">Out of consensus: </span>
            <span className="text-small ">{missingNodes.map(node => node.domain).join(', ')}</span>
        </div> : null}
    </Tooltip>
}

export default OracleHealthMapView