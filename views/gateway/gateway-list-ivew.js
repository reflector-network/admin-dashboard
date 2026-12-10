import React, {useCallback, useEffect, useRef, useState} from 'react'
import {CopyToClipboard} from '@stellar-expert/ui-framework'
import {getStatistics} from '../../api/interface'
import {signData} from '../../providers/albedo-provider'
import clientStatus from '../../state/client-status'
import AddGatewayView from './add-gateway-view'
import ChangeKeyView from './change-key-view'
import {validateGateways, decideGatewayToAdd} from './gateway-validator'
import {deriveGatewayKeys} from './gateway-keys.mjs'
import {describeReplacement, listWithGateway} from './gateway-validation.mjs'
import {
    describeSwitchRefusal,
    endKeyChange,
    isListFrozen,
    keyChangeTexts,
    readKeyChange,
    showKeyChange,
    startKeyChange
} from './key-change.mjs'
import {
    firstSetupScriptNote,
    gatewayOffer,
    nodeTooOldNotice,
    readNodeVersion,
    versionRetryInterval,
    waitingForVersionNotice
} from './node-version.mjs'

/**
 * The node's gateway list, with the script and the form that add a gateway, and the change of the gateway key
 * @param {{gateways: string[], challenge: string, updateGateways: function, changeChallenge: function(string): Promise,
 * reloadGateways: function, loadConfig: function, firstSetup: boolean, alwaysReveal: boolean}} props - changeChallenge:
 * switches the node to another challenge with the same list, given by the main gateway page only; reloadGateways: reads
 * the node's gateway state again and shows it, given by the main gateway page only; firstSetup: the list of the first
 * setup, where the node may not be in the cluster config yet; its script says which node version its gateways need, and
 * a gateway the orchestrator could not check because it does not know the node may be added without the check
 * @return {JSX.Element}
 */
export default function GatewayListView({
    gateways, challenge, updateGateways, changeChallenge, reloadGateways, loadConfig, firstSetup = false,
    alwaysReveal = false
}) {
    const [showEditor, setShowEditor] = useState(false)
    //both gateway keys; null while the wallet has not given them, false once it refused a signature
    const [keys, setKeys] = useState(null)
    //the next challenge of a key change that was started; null while none is
    const [nextChallenge, setNextChallenge] = useState(null)
    const mainPage = !firstSetup && !!changeChallenge
    const [gatewaysStatus, setGatewaysStatus] = useState({})
    //an add check is running: nothing else changes the list until it ends
    const [checking, setChecking] = useState(false)
    const checkRunning = useRef(false)
    //what an add check reads when it ends, seconds after the click
    const latest = useRef({})
    latest.current = {gateways, challenge, keys, updateGateways, mounted: true}
    const offer = useGatewayOffer(mainPage)

    useEffect(() => () => {
        //a check that ends after the list is gone adds nothing
        latest.current = {}
    }, [])

    useEffect(() => {
        setKeys(null)
        if (!challenge)
            return
        //keys that arrive after the challenge changed belong to the old challenge and are dropped
        let current = true
        deriveGatewayKeys(challenge, signData)
            .then(keys => current && setKeys(keys))
            .catch(e => {
                console.error(e)
                if (!current)
                    return
                setKeys(false)
                notify({type: 'error', message: 'Failed to generate gateway validation message'})
            })
        return () => {
            current = false
        }
    }, [challenge])

    useEffect(() => {
        //a key change that was started and not finished is picked up again after a reload
        setNextChallenge(mainPage && challenge ? readKeyChange(localStorage, challenge) : null)
    }, [challenge, mainPage])

    const startChange = useCallback(() => setNextChallenge(startKeyChange(localStorage, challenge)), [challenge])
    const cancelChange = useCallback(() => {
        endKeyChange(localStorage)
        setNextChallenge(null)
        //a switch whose answer was lost may have reached the node: the state read again shows the challenge the node
        //uses, so a change the node already took is not offered again
        if (reloadGateways)
            reloadGateways()
    }, [reloadGateways])
    //the change stays open, and the list frozen, until the switch is saved and the list loaded again; a refused or
    //failed switch leaves it open and stored. The list is checked again at the switch: an outdated gateway holds one
    //key and would refuse the node afterwards, so the node is not switched while the list holds one
    const applyChange = useCallback(async newChallenge => {
        const statuses = await validateGateways(gateways, keys)
        if (latest.current.mounted)
            setGatewaysStatus(statuses)
        const refusal = describeSwitchRefusal(gateways, statuses)
        if (refusal) {
            notify({type: 'error', message: refusal})
            throw new Error(refusal)
        }
        await changeChallenge(newChallenge)
        endKeyChange(localStorage)
        if (latest.current.mounted)
            setNextChallenge(null)
    }, [changeChallenge, gateways, keys])

    const finishEditing = useCallback(() => setShowEditor(false), [])
    const removeGateway = useCallback(gatewayToRemove => {
        confirm(`Remove ${gatewayToRemove} from the gateway list?`)
            .then(() => {
                const newList = gateways.slice(0)
                newList.splice(newList.indexOf(gatewayToRemove), 1)
                updateGateways(newList)
                setShowEditor(false)
            })
    }, [gateways, updateGateways])

    const addGateway = useCallback(async gatewayToAdd => {
        //one check at a time, also for two presses that come before the next render
        if (checkRunning.current)
            return
        checkRunning.current = true
        setChecking(true)
        //the check takes seconds: its result counts only for the challenge and the keys it was made with, and the
        //gateway joins the list as it is when the operator confirms
        const {challenge: checkedChallenge, keys: checkedKeys} = latest.current
        const isCurrent = () => latest.current.challenge === checkedChallenge && latest.current.keys === checkedKeys
        try {
            //a gateway is added only after the orchestrator has checked it: version 1.1.0 or later, created with the script
            const outcome = await decideGatewayToAdd(gatewayToAdd, checkedKeys, firstSetup)
            if (!isCurrent())
                return
            if (outcome.refusal) {
                notify({type: 'error', message: `The gateway was not added. ${outcome.refusal}`})
                return
            }
            const confirmed = await confirm(outcome.question).then(() => true, () => false)
            if (!confirmed || !isCurrent())
                return
            const newList = listWithGateway(latest.current.gateways, gatewayToAdd, outcome)
            if (!newList)
                return
            latest.current.updateGateways(newList)
            setShowEditor(false)
        } finally {
            checkRunning.current = false
            if (latest.current.mounted)
                setChecking(false)
        }
    }, [firstSetup])

    useEffect(() => {
        if (!keys || !gateways)
            return
        validateGateways(gateways, keys)
            .then(setGatewaysStatus)
    }, [gateways, keys])

    if (!gateways)
        return <div className="loader"/>

    const keyChangeState = {mainPage, gateways, keys, offer, checking, open: !!nextChallenge}
    //while a key change is open no gateway is added or removed, until it is cancelled or the switch is saved and the
    //list loaded again
    const frozen = isListFrozen(keyChangeState)

    let adding
    if (frozen) {
        adding = <div className="space dimmed text-small">{keyChangeTexts.frozenList}</div>
    } else if (offer === 'waiting') {
        //the main page offers no script while the node's version is not known, and keeps asking for it
        adding = <div className="space dimmed text-small">{waitingForVersionNotice}</div>
    } else if (offer === 'tooOld') {
        adding = <div className="segment warning space text-small">{nodeTooOldNotice}</div>
    } else if (keys === false) {
        //the wallet refused a signature: without the keys there is no script and no check of a gateway to add
        adding = null
    } else if (showEditor) {
        adding = <AddGatewayView gateways={gateways} keys={keys} scriptNote={firstSetup ? firstSetupScriptNote : null}
                                 checking={checking} onCancel={finishEditing} onAdd={addGateway}/>
    } else {
        adding = <div className="space"><a href="#" className="icon-add-circle" onClick={() => setShowEditor(true)}>Add gateway</a></div>
    }

    let keyChange = null
    const keyChangeShown = showKeyChange(keyChangeState)
    if (keyChangeShown === 'change') {
        keyChange = <ChangeKeyView key={nextChallenge} nextChallenge={nextChallenge} keys={keys} checking={checking}
                                   onApply={applyChange} onCancel={cancelChange}/>
    } else if (keyChangeShown === 'link') {
        keyChange = <div className="space"><a href="#" className="icon-key" onClick={startChange}>Change gateway key</a></div>
    }

    return <>
        {!gateways.length ?
            //no upload while a check runs: it would replace the list and the challenge under the check
            (checking ? null : <GatewayConfigLoader loadConfig={loadConfig}/>) :
            <ul className="space">
                {gateways.map(gateway =>
                    <GatewayRecord key={gateway} gateway={gateway} onRemove={checking || frozen ? null : removeGateway}
                                   offer={offer} status={gatewaysStatus[gateway]} alwaysReveal={alwaysReveal}/>)}
            </ul>}
        <hr className="space"/>
        {adding}
        {keyChange}
    </>
}

/**
 * What the list offers for the version the signed-in operator's node reports in the orchestrator's statistics, the one
 * the dashboard page shows under "Software version". The statistics are asked for when the list opens and, while the
 * main page waits for the version, again every 15 seconds until they hold it
 * @param {boolean} mainPage - the main gateway page; false in the first setup
 * @return {'offered'|'waiting'|'tooOld'} see gatewayOffer
 */
function useGatewayOffer(mainPage) {
    const [version, setVersion] = useState()
    const [question, setQuestion] = useState(0)
    const offer = gatewayOffer(version, mainPage)
    useEffect(() => {
        //an answer that comes after the next question was asked is dropped
        let current = true
        getStatistics()
            .then(statistics => {
                if (current)
                    setVersion(readNodeVersion(statistics, clientStatus.clientPublicKey))
            })
            //without statistics the version is not known
            .catch(e => console.error(e))
        return () => {
            current = false
        }
    }, [question])
    useEffect(() => {
        if (offer !== 'waiting')
            return
        const timer = setTimeout(() => setQuestion(asked => asked + 1), versionRetryInterval)
        return () => clearTimeout(timer)
    }, [offer, question])
    return offer
}

function GatewayRecord({gateway, status, offer, onRemove, alwaysReveal}) {
    const [revealed, setRevealed] = useState(alwaysReveal)
    let gatewayCaption = gateway
    if (!revealed && !alwaysReveal) {
        gatewayCaption = gateway.substring(0, 10) + '*'.repeat(gateway.length - 10)
    }
    const replacement = describeReplacement(status, offer)
    return <li key={gateway} className="micro-space">
        <i className="icon-agile"/>
        <code onMouseEnter={() => setRevealed(true)} onMouseLeave={() => setRevealed(false)} style={{cursor: 'default'}}>{gatewayCaption}</code>
        <CopyToClipboard text={gateway}/>
        {!!onRemove && <a href="#" className="icon-cancel" title="Remove gateway from configuration" onClick={() => onRemove(gateway)}/>}&emsp;
        <span className="text-small dimmed" style={{cursor: 'help'}}> <GatewayStatus status={status}/></span>
        {!!replacement && <div className="text-tiny dimmed block-indent">{replacement}</div>}
    </li>
}

function GatewayStatus({status}) {
    if (!status)
        return null
    if (status === 'healthy')
        return <span className="icon-ok"> healthy</span>
    return <span className="icon-warning-circle color-warning"> {status}</span>
}

function GatewayConfigLoader({loadConfig}) {
    const [uploadVisible, setUploadVisible] = useState(false)
    const parse = useCallback(e => {
        const fileReader = new FileReader()
        fileReader.onload = e => {
            try {
                const {urls, challenge} = JSON.parse(e.target.result)
                if (typeof challenge !== 'string' || !challenge.length)
                    return notify({type: 'warning', message: 'Invalid challenge'})
                if (!(urls instanceof Array) || !urls.length)
                    notify({type: 'warning', message: 'The file doesn\'t contain gateway URLs'})
                loadConfig({gateways: urls, challenge})
            } catch (e) {
                notify({type: 'warning', message: 'Invalid file format'})
            }
        }
        fileReader.readAsText(e.target.files[0], 'UTF-8')
    }, [])
    if (!loadConfig)
        return <div className="dimmed text-tiny space text-center">(no configured gateways so far)</div>
    return <div className="dimmed text-tiny space text-center">(add gateways or{' '}
        <a href="#" className="icon-upload" onClick={() => setUploadVisible(true)}>upload your gateways.json </a> config file)
        {uploadVisible && <div><input type="file" style={{width: '10em', display: 'inline-block'}} onChange={parse}/></div>}
    </div>
}
