import React, {useCallback, useEffect, useRef, useState} from 'react'
import {Button} from '@stellar-expert/ui-framework'
import {signData} from '../../providers/albedo-provider'
import GatewayScriptView from './gateway-script-view'
import {deriveGatewayKeys} from './gateway-keys.mjs'
import {readGatewayAddress, listWithoutGateway} from './gateway-validation.mjs'
import {changeScriptKeys, keyChangeTexts, readSwitchList, saveSwitchList, switchListWithAddress} from './key-change.mjs'

/**
 * Changes the node's gateway keys: every gateway is created with the new key 2, then the node is switched to the new
 * challenge
 * @param {{nextChallenge: string, challenge: string, gateways: string[], checking: boolean, onApply: function(string,
 * {validationKey: string, signingKey: string}, string[]): Promise, onCancel: function}} props - the challenge the new
 * keys are made from; the node's current challenge and list, from which step 2 starts; whether a list write runs,
 * during which the node is not switched; `onApply(challenge, nextKeys, addresses)` checks the addresses of step 2 with
 * the new keys, switches the node to the new challenge and settles once the list has been loaded again, after which the list
 * closes this view; it rejects, having shown why, when a gateway does not take the new key, the list could not be
 * checked, or the switch failed
 * @return {JSX.Element}
 */
export default function ChangeKeyView({nextChallenge, challenge, gateways, checking = false, onApply, onCancel}) {
    //the keys of the next challenge; null while the wallet has not given them, false once it refused a signature
    const [nextKeys, setNextKeys] = useState(null)
    const [applying, setApplying] = useState(false)
    const [port, setPort] = useState(sessionStorage.getItem('gateway-port') || '8080')
    const [ip, setIp] = useState('')
    //the addresses the node switches to; every edit is kept with the change, so a reload does not lose it
    const [switchList, setSwitchList] = useState(() => readSwitchList(localStorage, challenge, gateways))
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

    const changeIp = useCallback(e => setIp(e.target.value.replace(/[^\d.]/g, '')), [])

    const updateList = useCallback(list => {
        saveSwitchList(localStorage, challenge, list)
        setSwitchList(list)
    }, [challenge])

    const removeAddress = useCallback(e => {
        e.preventDefault()
        const url = e.currentTarget.dataset.url
        if (checking || applying)
            return
        const list = listWithoutGateway(switchList, url)
        if (list)
            updateList(list)
    }, [checking, applying, switchList, updateList])

    const addAddress = useCallback(() => {
        if (checking || applying)
            return
        const address = readGatewayAddress(ip, port)
        const added = address.refusal ? address : switchListWithAddress(switchList, address.url)
        if (added.refusal)
            return notify({type: 'warning', message: added.refusal})
        updateList(added.list)
        setIp('')
    }, [checking, applying, ip, port, switchList, updateList])

    const apply = useCallback(() => {
        //the button is disabled meanwhile; this also holds for a press that comes before the next render
        if (checking || applying)
            return
        confirm(keyChangeTexts.confirmSwitch)
            .then(() => {
                setApplying(true)
                //a failure was shown by onApply and leaves the change open, to be switched again
                return onApply(nextChallenge, nextKeys, switchList)
                    .catch(() => mounted.current && setApplying(false))
            }, () => null)
    }, [checking, applying, nextChallenge, nextKeys, switchList, onApply])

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

    const scriptKeys = changeScriptKeys(nextKeys)
    if (!scriptKeys)
        return <div className="loader"/>

    return <div className="space">
        <hr/>
        <h3>Change the gateway key</h3>
        <p className="dimmed text-tiny">{keyChangeTexts.intro}</p>
        <h4>1. {keyChangeTexts.step1}</h4>
        <GatewayScriptView keys={scriptKeys} port={port} onPortChange={changePort}/>
        <h4>2. {keyChangeTexts.step2}</h4>
        <p className="dimmed text-tiny">{keyChangeTexts.addressesNote}</p>
        {switchList.length ?
            <ul className="text-small">
                {switchList.map(url => <li key={url}>
                    <span>{url}</span>&nbsp;
                    {!checking && !applying && <a href="#" data-url={url} onClick={removeAddress}>remove</a>}
                </li>)}
            </ul> :
            <p className="dimmed text-small">No addresses: the node will have no gateways after the switch.</p>}
        <div className="row">
            <div className="column column-60">
                <label>IP address</label>
                <input type="text" value={ip} onChange={changeIp}/>
            </div>
            <div className="column column-40">
                <label>Port</label>
                <input type="text" value={port} onChange={changePort}/>
            </div>
        </div>
        <div className="row space">
            <div className="column column-50">
                <Button outline block disabled={checking || applying} onClick={addAddress}>Add address</Button>
            </div>
        </div>
        <h4>3. {keyChangeTexts.step3}</h4>
        <p className="dimmed text-tiny">
            The page checks every address of step 2 with the new key first, and switches the node only when all of them
            take it. From then on the node uses the new key and these addresses, and this page checks the gateways with it.
        </p>
        <div className="row">
            <div className="column column-50">
                <Button outline block disabled={applying} onClick={onCancel}>Cancel the change</Button>
            </div>
            <div className="column column-50">
                <Button block disabled={checking || applying} loading={applying} onClick={apply}>{keyChangeTexts.step3}</Button>
            </div>
        </div>
    </div>
}
