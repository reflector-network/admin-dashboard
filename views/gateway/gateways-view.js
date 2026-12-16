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
    //the node's signedOnly flag; undefined for a node that does not report it
    const [signedOnly, setSignedOnly] = useState()
    const [loadError, setLoadError] = useState(null)
    const [_, loadGateways] = useState(0)
    //shows a gateway state read from the node
    const show = useCallback(state => {
        setGateways(state.gateways)
        setChallenge(state.challenge)
        setUnusable(state.unusable)
        setSignedOnly(state.signedOnly)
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
    //the flag goes along only for a node that reported one in its last answer
    const updateGateways = useCallback((newGateways, newSignedOnly) => getGatewaysInfo()
        .then(res => {
            const reloaded = readGatewaysState(res)
            if (!maySaveList(challenge, reloaded, newSignedOnly, signedOnly)) {
                show(reloaded)
                notify({type: 'warning', message: changedElsewhereNotice})
                return
            }
            return updateGatewaysInfo({
                challenge,
                urls: newGateways,
                signedOnly: reloaded.signedOnly === undefined ? undefined : newSignedOnly
            })
                .then(() => {
                    notify({type: 'success', message: 'Gateways configuration updated'})
                    //the list is locked until the reloaded one is shown; a failed reload shows what a failed load shows
                    return load()
                })
        })
        .catch(e => {
            notify({type: 'error', message: 'Failed to update gateways configuration. ' + (e?.message || '')})
        }), [challenge, signedOnly, show, load])

    //a failed switch: the node's state is read again, because the save may have reached the node with its answer lost: a
    //node that uses the new challenge has switched, and this resolves to 'switched' (the list is already loaded again).
    //Otherwise it rejects, and the change stays open
    const switchFailed = useCallback((newChallenge, e) => load().then(reloaded => {
        if (readFailedSwitch(newChallenge, reloaded) === 'switched')
            return 'switched'
        notify({type: 'error', message: 'Failed to switch the node to the new gateway key. ' + (e?.message || '')})
        throw e
    }), [load])

    //the node's state is read before every switch, and the switch is made only while the node uses the page's challenge
    //and reports the flag the page worked from (what maySaveList checks): a node whose flag or challenge was changed
    //elsewhere is shown as it is now, as for a list save. A node that uses the new challenge already is shown and the
    //switch resolves to 'switched'. A read that fails is a failed switch: it resolves to 'switched' when the node turns
    //out to use the new challenge already, and rejects in every other case
    const keyChangeMayGo = useCallback((newChallenge, newSignedOnly) => {
        return getGatewaysInfo().then(res => {
            //a node that answers a challenge that is not text just before the switch: nothing is saved
            let reloaded
            try {
                reloaded = readGatewaysState(res)
            } catch (e) {
                notify({type: 'error', message: e?.message || String(e)})
                throw e
            }
            if (reloaded.challenge === newChallenge) {
                show(reloaded)
                return 'switched'
            }
            if (!maySaveList(challenge, reloaded, newSignedOnly, signedOnly)) {
                show(reloaded)
                notify({type: 'warning', message: changedElsewhereNotice})
                throw new Error(changedElsewhereNotice)
            }
        }, e => switchFailed(newChallenge, e))
    }, [challenge, signedOnly, show, switchFailed])

    //the node derives both gateway keys from the challenge, so a new challenge gives new keys; the switch saves the list
    //it is given (the addresses of step 2, or an empty list) with the new challenge.
    //It settles only after the switch has been saved and the list loaded again: until then the key change stays open
    //and the list frozen. A failed save is checked against the node's state read again (switchFailed). A switch that
    //keyChangeMayGo found already made is not saved again; the success notice is shown once, in every case
    const changeChallenge = useCallback((newChallenge, newSignedOnly, urls, notice = keyChangeTexts.switched) =>
        keyChangeMayGo(newChallenge, newSignedOnly)
            .then(checked => checked === 'switched' ? undefined : updateGatewaysInfo({
                challenge: newChallenge,
                urls,
                signedOnly: signedOnly === undefined ? undefined : newSignedOnly
            })
                .then(
                    //the node uses the new challenge from here on, also when the list cannot be loaded again
                    () => load(),
                    e => switchFailed(newChallenge, e)))
            .then(() => {
                notify({type: 'success', message: notice})
            }), [signedOnly, load, keyChangeMayGo, switchFailed])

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
                <GatewayListView gateways={gateways} challenge={challenge} signedOnly={signedOnly} updateGateways={updateGateways}
                                 changeChallenge={changeChallenge} reloadGateways={load}/>}
    </ConfigLayout>
}
