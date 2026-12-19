import React, {useMemo} from 'react'
import {parseQuery, useLocation} from '@stellar-expert/ui-framework'
import {toSortedJson} from '../util/sorted-json.mjs'
import UpdateNodeView from '../server-config/nodes/update-node-view'
import AddAssetsView from '../server-config/oracles/add-assets-view'
import UpdatePeriodView from '../server-config/oracles/update-period-view'
import ConfigurationChangesView from '../server-config/changes/configuration-changes-view'
import UpdateBaseFeeView from '../server-config/subscriptions/update-base-fee-view'
import ConfigurationHistoryView from './configuration-history-view'
import ConfigurationLogsView from './server-logs-view'
import NotificationSettingsView from './notification-settings-view'
import DataFetchView from './data-fetch-view'
import GatewaysView from '../gateway/gateways-view'

export default function SettingsSectionView({configuration}) {
    const location = useLocation()
    const {section = 'about', contract} = parseQuery(location.search)

    const sourceConfig = configuration.currentConfig?.config.config
    const pendingConfig = configuration.pendingConfig?.config.config ?? null
    //a refresh that changes only signatures or statuses keeps the forms as they are; a change of the section, of the
    //contract, of the current config or of the pending config (as after the operator's own proposal) resets them
    const configKey = toSortedJson(sourceConfig)
    const pendingKey = toSortedJson(pendingConfig)
    //eslint-disable-next-line react-hooks/exhaustive-deps
    const currentConfig = useMemo(() => sourceConfig, [configKey])
    const settings = useMemo(() => ({
        description: '',
        expirationDate: '',
        timestamp: 0,
        config: {...currentConfig, minDate: 0}
    //a new object resets the forms; the keys name what must reset them
    //eslint-disable-next-line react-hooks/exhaustive-deps
    }), [currentConfig, pendingKey, section, contract])

    if (!configuration.currentConfig)
        return <AboutSectionView/>

    switch (section) {
        case 'assets':
            return <AddAssetsView settings={settings} currentConfig={currentConfig} contractId={contract}/>
        case 'period':
            return <UpdatePeriodView settings={settings} currentConfig={currentConfig} contractId={contract}/>
        case 'baseFee':
            return <UpdateBaseFeeView settings={settings} currentConfig={currentConfig} contractId={contract}/>
        case 'upgrade':
            return <ConfigurationChangesView configuration={configuration}/>
        case 'history':
            return <ConfigurationHistoryView/>
        case 'logs':
            return <ConfigurationLogsView/>
        case 'fetch':
            return <DataFetchView/>
        case 'notification':
            return <NotificationSettingsView/>
        case 'gateways':
            return <GatewaysView/>
        case 'nodes':
        default:
            return <UpdateNodeView settings={settings} currentConfig={currentConfig}/>
    }
}

function AboutSectionView() {
    return <div className="segment blank h-100">
        <div>
            <h3>About</h3>
            <hr className="flare"/>
            <div className="space">
                Welcome to the Reflector node dashboard.
                <p>
                    Here you can manage your node, vote for DAO decisions, add assets to the oracle and adjust cluster settings.
                </p>
            </div>
        </div>
    </div>
}