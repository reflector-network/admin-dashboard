import React, {useCallback, useEffect, useRef, useState} from 'react'
import {Button} from '@stellar-expert/ui-framework'
import {signData} from '../../providers/albedo-provider'
import GatewayScriptView from './gateway-script-view'
import {deriveGatewayKeys} from './gateway-keys.mjs'
import {changeScriptKeys, keyChangeTexts} from './key-change.mjs'

/**
 * Changes the node's gateway keys without a moment in which the node and a gateway hold different keys: every gateway
 * is re-created with the new key 2 and the current one, then the node is switched to the new challenge
 * @param {{nextChallenge: string, keys: {validationKey: string, signingKey: string}, checking: boolean,
 * onApply: function(string): Promise, onCancel: function}} props - the challenge the new keys are made from; the keys of
 * the node's current challenge; whether an add check runs, during which the node is not switched; `onApply(challenge)`
 * checks the list, switches the node to the new challenge and settles once the list has been loaded again, after which
 * the list closes this view; it rejects, having shown why, when the list holds an outdated gateway, could not be
 * checked, or the switch failed
 * @return {JSX.Element}
 */
export default function ChangeKeyView({nextChallenge, keys, checking = false, onApply, onCancel}) {
    //the keys of the next challenge; null while the wallet has not given them, false once it refused a signature
    const [nextKeys, setNextKeys] = useState(null)
    const [applying, setApplying] = useState(false)
    const [port, setPort] = useState(sessionStorage.getItem('gateway-port') || '8080')
    const mounted = useRef(true)

    useEffect(() => () => {
        mounted.current = false
    }, [])

    useEffect(() => {
        setNextKeys(null)
        //keys that arrive after the next challenge changed belong to the old one and are dropped
        let current = true
        deriveGatewayKeys(nextChallenge, signData)
            .then(derived => current && setNextKeys(derived))
            .catch(e => {
                console.error(e)
                if (!current)
                    return
                setNextKeys(false)
                notify({type: 'error', message: 'Failed to generate the new gateway validation key'})
            })
        return () => {
            current = false
        }
    }, [nextChallenge])

    const changePort = useCallback(e => {
        const port = e.target.value.replace(/\D/g, '')
        setPort(port)
        sessionStorage.setItem('gateway-port', port)
    }, [])

    const apply = useCallback(() => {
        //the button is disabled meanwhile; this also holds for a press that comes before the next render
        if (checking || applying)
            return
        confirm(keyChangeTexts.confirmSwitch)
            .then(() => {
                setApplying(true)
                //a failure was shown by onApply and leaves the change open, to be switched again
                return onApply(nextChallenge)
                    .catch(() => mounted.current && setApplying(false))
            }, () => null)
    }, [checking, applying, nextChallenge, onApply])

    if (nextKeys === false) //the wallet refused: no new keys, so no script; the change can only be cancelled
        return <div className="space">
            <hr/>
            <h3>Change the gateway key</h3>
            <div className="row">
                <div className="column column-50">
                    <Button outline block onClick={onCancel}>Cancel the change</Button>
                </div>
            </div>
        </div>

    const scriptKeys = changeScriptKeys(nextKeys, keys)
    if (!scriptKeys)
        return <div className="loader"/>

    return <div className="space">
        <hr/>
        <h3>Change the gateway key</h3>
        <p className="dimmed text-tiny">{keyChangeTexts.intro}</p>
        <h4>1. {keyChangeTexts.step1}</h4>
        <GatewayScriptView keys={scriptKeys} port={port} onPortChange={changePort}/>
        <h4>2. {keyChangeTexts.step2}</h4>
        <p className="dimmed text-tiny">
            The page checks the gateways first: the node is not switched while the list holds an outdated gateway.
            From then on the node uses the new key, and this page validates the gateways with it.
        </p>
        <div className="row">
            <div className="column column-50">
                <Button outline block disabled={applying} onClick={onCancel}>Cancel the change</Button>
            </div>
            <div className="column column-50">
                <Button block disabled={checking || applying} loading={applying} onClick={apply}>{keyChangeTexts.step2}</Button>
            </div>
        </div>
        <h4>3. {keyChangeTexts.step3}</h4>
    </div>
}
