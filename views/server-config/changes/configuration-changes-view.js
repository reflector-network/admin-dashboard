import React from 'react'
import {UtcTimestamp} from '@stellar-expert/ui-framework'
import UpdateRequestVotingView from '../../components/update-request-voting-view'
import ConfigLayout from '../config-layout'
import {configOf} from '../../components/review-gate.mjs'

export default function ConfigurationChangesView({configuration}) {
    const pending = configOf(configuration, 'update')
    const scheduled = !!pending && <span className="text-tiny">
        Scheduled <UtcTimestamp date={pending.timestamp || 0}/>
    </span>
    return <ConfigLayout title="Pending cluster settings update" primaryAction={scheduled}>
        {/*always mounted, so a proposal withdrawn while shown keeps its notice*/}
        <UpdateRequestVotingView configuration={configuration} place="section"/>
        {!pending && <div className="double-space text-center text-tiny dimmed">(no pending updates at the moment)</div>}
    </ConfigLayout>
}
