import React, {useCallback, useEffect, useRef, useState} from 'react'
import {setStellarNetwork, useLocation} from '@stellar-expert/ui-framework'
import {navigation, parseQuery} from '@stellar-expert/ui-framework'
import {getCurrentConfig} from '../../api/interface'
import SettingsSection from '../components/settings-view'
import NodeStatisticsView from '../components/node-statistics-view'
import UpdateNodeNavigationView from '../components/update-node-navigation-view'
import UpdateRequestVotingView from '../components/update-request-voting-view'
import {replaceCopy} from '../components/review-gate.mjs'

const configRefreshInterval = 30//30 seconds

export default function DashboardPage() {
    //the one copy of the configuration every view of the page reads
    const [configuration, setConfiguration] = useState()
    const location = useLocation()
    const {reload: loaded} = parseQuery(location.search)
    const loadCounter = useRef(0)
    const switchTimer = useRef(null)
    const isMounted = useRef(true)
    navigation.updateQuery({reload: undefined})

    //a quiet load is the periodic refresh: its failure is only logged
    const updateConfig = useCallback((quiet = false) => {
        const loadId = ++loadCounter.current
        getCurrentConfig()
            .then(res => {
                if (res.error)
                    throw new Error(res.error)
                //a newer load already replaced the copy, or the page is gone
                if (!isMounted.current || loadId !== loadCounter.current)
                    return
                //redirect to server configuration file if configuration doesn't exist
                if (!res.currentConfig && !res.pendingConfig)
                    return navigation.navigate('/config')
                setConfiguration(prev => replaceCopy(prev, res))
                //hide information when update will be completed
                clearTimeout(switchTimer.current)
                switchTimer.current = null
                if (res?.pendingConfig?.config.status === 'pending') {
                    const now = new Date().getTime()
                    const timeToApply = res.pendingConfig.config.timestamp - now
                    if (timeToApply > 0)
                        switchTimer.current = setTimeout(() => {
                            updateConfig()
                            notify({type: 'success', message: 'New configuration is applied'})
                        }, timeToApply)
                }
                //set global network
                let network = res.currentConfig?.config.config.network
                if (network === 'pubnet') {
                    network = 'public'
                }
                setStellarNetwork(network)
            })
            .catch(error => {
                if (quiet)
                    return console.error(error)
                notify({type: 'error', message: error?.message || 'Failed to get configuration'})
            })
    }, [])

    //getting actual configuration after the upgrade
    useEffect(() => {
        if (!loaded)
            updateConfig()
    }, [loaded, updateConfig])

    //the periodic refresh replaces the same copy
    useEffect(() => {
        const refresh = setInterval(() => updateConfig(true), configRefreshInterval * 1000)
        return () => clearInterval(refresh)
    }, [updateConfig])

    useEffect(() => {
        isMounted.current = true
        return () => {
            isMounted.current = false
            clearTimeout(switchTimer.current)
        }
    }, [])

    if (!configuration)
        return <div className="loader"/>

    return <div>
        <div className="row relative" style={{zIndex: '1'}}>
            <div className="column column-25">
                <div className="segment" style={{minHeight: '50vh'}}>
                    <UpdateNodeNavigationView configuration={configuration}/>
                </div>
                <div className="space mobile-only"/>
            </div>
            <div className="column column-75">
                <div className="flex-column h-100">
                    {!!configuration && <UpdateRequestVotingView configuration={configuration} place="banner"/>}
                    <SettingsSection configuration={configuration}/>
                </div>
            </div>
        </div>
        <div className="space">
            <NodeStatisticsView contracts={configuration.currentConfig?.config.config.contracts}/>
        </div>
    </div>
}