import React, {useCallback, useEffect, useState} from 'react'
import {getGatewaysInfo, updateGatewaysInfo} from '../../api/interface'
import ConfigLayout from '../server-config/config-layout'
import GatewayListView from './gateway-list-ivew'
import InitGatewaysConfigView from './init-gateways-config-view'
import GatewaysDescription from './gateways-description-view'
import {changedElsewhereNotice, describeUnusable, maySaveList, readGatewaysFailure, readGatewaysState} from './gateway-state.mjs'
import {keyChangeTexts, readFailedSwitch} from './key-change.mjs'

export default function GatewaysView() {
    const [gateways, setGateways] = useState()
    const [challenge, setChallenge] = useState()
    const [noConfig, setNoConfig] = useState(false)
    const [unusable, setUnusable] = useState(false)
    const [loadError, setLoadError] = useState(null)
    const [_, loadGateways] = useState(0)
    //shows a gateway state read from the node
    const show = useCallback(state => {
        setGateways(state.gateways)
        setChallenge(state.challenge)
        setUnusable(state.unusable)
        setNoConfig(state.noConfig)
        setLoadError(null)
        //the setup screen keeps its temporary challenge in localStorage
        if (!state.noConfig)
            localStorage.removeItem('tmp_challenge')
    }, [])
    //loads the gateway state and shows it; resolves once the answer has come back: to the state read, or to null when
    //the request failed, which the page then shows in place of the list
    const load = useCallback(() => getGatewaysInfo()
        .then(res => {
            const state = readGatewaysState(res)
            show(state)
            return state
        })
        .catch(e => {
            console.error(e)
            //a refusal, for example a node that is not connected, is not a missing config: it never leads to setup
            const failure = readGatewaysFailure(e)
            notify({type: 'error', message: 'Failed to load gateway configuration. ' + failure.loadError})
            setNoConfig(failure.noConfig)
            setUnusable(false)
            setLoadError(failure.loadError)
            return null
        }), [show])

    useEffect(() => {
        load()
    }, [_, load])

    //the saved list carries the page's challenge, so it is saved only while the node still uses that challenge: a page
    //that holds an old one would switch the node back to it
    const updateGateways = useCallback(newGateways => getGatewaysInfo()
        .then(res => {
            const reloaded = readGatewaysState(res)
            if (!maySaveList(challenge, reloaded)) {
                show(reloaded)
                notify({type: 'warning', message: changedElsewhereNotice})
                return
            }
            return updateGatewaysInfo({challenge, urls: newGateways})
                .then(() => {
                    notify({type: 'success', message: 'Gateways configuration updated'})
                    loadGateways(new Date().getTime())
                })
        })
        .catch(e => {
            notify({type: 'error', message: 'Failed to update gateways configuration. ' + (e?.message || '')})
        }), [challenge, show])

    //the node derives both gateway keys from the challenge, so a new challenge gives new keys for the same gateway list.
    //It settles only after the switch has been saved and the list loaded again: until then the key change stays open
    //and the list frozen. A failed save is checked against the node's state read again, because the save may have
    //reached the node with its answer lost: a node that uses the new challenge has switched. Otherwise it rejects, and
    //the change stays open
    const changeChallenge = useCallback(newChallenge => updateGatewaysInfo({challenge: newChallenge, urls: gateways})
        .then(
            //the node uses the new challenge from here on, also when the list cannot be loaded again
            () => load(),
            e => load().then(reloaded => {
                if (readFailedSwitch(newChallenge, reloaded) === 'switched')
                    return
                notify({type: 'error', message: 'Failed to switch the node to the new gateway key. ' + (e?.message || '')})
                throw e
            }))
        .then(() => {
            notify({type: 'success', message: keyChangeTexts.switched})
        }), [gateways, load])

    const retryLoad = useCallback(() => loadGateways(new Date().getTime()), [])

    const unusableWarning = describeUnusable({gateways, unusable})

    return <ConfigLayout title="Node gateways" description={<GatewaysDescription/>}>
        {!!unusableWarning && <div className="segment warning space">{unusableWarning}</div>}
        {loadError ?
            <div className="segment error space">
                <h3>Could not load the gateway configuration</h3>
                <div className="space text-small">{loadError}</div>
                <div className="space"><a href="#" onClick={retryLoad}>Retry</a></div>
            </div> :
            noConfig ?
                <InitGatewaysConfigView/> :
                <GatewayListView gateways={gateways} challenge={challenge} updateGateways={updateGateways}
                                 changeChallenge={changeChallenge} reloadGateways={load}/>}
    </ConfigLayout>
}
