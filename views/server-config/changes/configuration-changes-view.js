import React from 'react'
import {UtcTimestamp} from '@stellar-expert/ui-framework'
import UpdateRequestVotingView from '../../components/update-request-voting-view'
import ConfigLayout from '../config-layout'
import {configOf} from '../../components/review-gate.mjs'

export default function ConfigurationChangesView({configuration}) {
    const pending = configOf(configuration, 'update')
    //without a planned time the orchestrator sets one when the proposal gets its majority; until then the timestamp is 0
    const scheduled = !!pending && <span className="text-tiny">
        {pending.timestamp ? <>Scheduled <UtcTimestamp date={pending.timestamp}/></> : 'The switch time is set when a majority approves'}
    </span>
    return <ConfigLayout title="Pending cluster settings update" primaryAction={scheduled}>
        {/*always mounted, so a proposal withdrawn while shown keeps its notice*/}
        <UpdateRequestVotingView configuration={configuration} place="section"/>
        {!pending && <div className="double-space text-center text-tiny dimmed">(no pending updates at the moment)</div>}
    </ConfigLayout>
}
