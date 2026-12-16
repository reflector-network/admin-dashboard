import React from 'react'
import {AccountAddress, ElapsedTime, UtcTimestamp} from '@stellar-expert/ui-framework'
import {shortenString} from '@stellar-expert/formatter'
import {resolveNodeName} from '../../api/interface'
import {formatStatValue, readNodeStatistics, typeTitle} from './node-statistics-format.mjs'

export default function NodeStatisticsRecordView({pubkey, stat, allNodes}) {
    const {
        version, startTime, totalProcessed, submittedTransactions, disconnectedNodes, contracts
    } = readNodeStatistics(stat, allNodes, pubkey)
    return <div className="text-small">
        <div>
            <span className="dimmed">Software version: </span>
            {formatStatValue(version)}
        </div>
        <div>
            <span className="dimmed">Uptime: </span>
            <span className="inline-block">
                {startTime ?
                    <><ElapsedTime ts={startTime}/>
                        <span className="dimmed text-tiny"> since <UtcTimestamp date={startTime}/></span></> :
                    'n/a'}
            </span>
        </div>
        <div>
            <span className="dimmed">Processed transactions: </span>
            <span className="inline-block">
                {formatStatValue(totalProcessed)}
            </span>
        </div>
        <div>
            <span className="dimmed">Submitted transactions: </span>
            <span className="inline-block">
                {formatStatValue(submittedTransactions)}
            </span>
        </div>
        {disconnectedNodes === null && <div>
            <span className="dimmed">Disconnected nodes: </span>
            <span className="inline-block">n/a</span>
        </div>}
        {disconnectedNodes?.length > 0 && <div>
            <span className="dimmed"><span className="icon-warning color-warning"/>Disconnected nodes: </span>
            <div className="text-small block-indent">
                {disconnectedNodes.map(node => <div key={node} className="nano-space">
                    <i className="icon-hexagon-dice color-warning"/>
                    {resolveNodeName(node)}
                </div>)}
            </div>
        </div>}

        <ContractStatisticsView statistics={contracts}/>
    </div>
}

function ContractStatisticsView({statistics = []}) {
    if (!statistics.length)
        return null

    return statistics.map(stat => <div key={stat.contractId}><Stats stat={stat}/></div>)
}

function Stats({stat}) {
    switch (stat.type) {
        case 'subscriptions':
            return <SubscriptionStatsView stat={stat}/>
        case 'dao':
            return <DaoStatsView stat={stat}/>
        default:
            return <OracleStatsView stat={stat}/>
    }
}

function SubscriptionStatsView({stat}) {
    return <ContractStatWrapper stat={stat} title="Subscriptions">
        {stat.isInitialized !== true && <div>
            <span className="dimmed">Contract status: </span>
            <span className="inline-block">{stat.isInitialized === false ? <><i className="icon-warning-circle color-warning"/> Not initialized</> : 'n/a'}</span>
        </div>}
        <div>
            <span className="dimmed">Root hash: </span>
            <span className="inline-block account-key">
                    {stat.syncDataHash ? shortenString(stat.syncDataHash, 8) : 'n/a'}
                </span>
        </div>
        <div>
            <span className="dimmed">Processed transactions: </span>
            <span className="inline-block">{formatStatValue(stat.totalProcessed)}</span>
        </div>
    </ContractStatWrapper>
}

function DaoStatsView({stat}) {
    return <ContractStatWrapper stat={stat} title="DAO">
        {stat.isInitialized !== true && <div>
            <span className="dimmed">Contract status: </span>
            <span className="inline-block">{stat.isInitialized === false ? <><i className="icon-warning-circle color-warning"/> Not initialized</> : 'n/a'}</span>
        </div>}
        <div>
            <span className="dimmed">Processed transactions: </span>
            <span className="inline-block">{formatStatValue(stat.totalProcessed)}</span>
        </div>
    </ContractStatWrapper>
}

//a price oracle or a beam: the node reports which of the two in the type of the statistics
function OracleStatsView({stat}) {
    return <ContractStatWrapper stat={stat} title={typeTitle(stat.type)}>
        {stat.isInitialized !== true && <div>
            <span className="dimmed">Contract status: </span>
            <span className="inline-block">{stat.isInitialized === false ? <><i className="icon-warning-circle color-warning"/> Not initialized</> : 'n/a'}</span>
        </div>}
        <div>
            <span className="dimmed">Last processed round: </span>
            <span className="inline-block">
                    {stat.lastOracleTimestamp ?
                        <ElapsedTime ts={stat.lastOracleTimestamp} suffix={<span className="dimmed"> ago</span>}/> :
                        'n/a'}
                </span>
        </div>
        <div>
            <span className="dimmed">Processed transactions: </span>
            <span className="inline-block">{formatStatValue(stat.totalProcessed)}</span>
        </div>
    </ContractStatWrapper>
}

function ContractStatWrapper({title, stat, children}) {
    return <>
        <h4 style={{margin: 0}}>
            {title ? title + ' ' : ''}<AccountAddress account={stat.contractId} name={false}/>
        </h4>
        <div className="block-indent text-small">{children}</div>
    </>
}