import React, {useCallback, useEffect, useRef, useState} from 'react'
import {CopyToClipboard} from '@stellar-expert/ui-framework'
import {getStatistics} from '../../api/interface'
import {signData} from '../../providers/albedo-provider'
import clientStatus from '../../state/client-status'
import AddGatewayView from './add-gateway-view'
import ChangeKeyView from './change-key-view'
import {checkGateways, checkGatewaysForSwitch, decideGatewayToAdd} from './gateway-validator'
import {deriveGatewayKeys} from './gateway-keys.mjs'
import {challengeTexts, isSignableChallenge, makeChallenge, readUploadedGateways} from './challenge-form.mjs'
import {describeReplacement, listWithGateway, listWithoutGateway} from './gateway-validation.mjs'
import {isCheckPending, readListKind, readSwitch, shownSwitchValue, signedOnlyTexts} from './signed-only.mjs'
import {decideSwitchSave, flagForCheckedList, flagForListSave} from './signed-only-save.mjs'
import {changedElsewhereNotice} from './gateway-state.mjs'
import SignedOnlySwitchView from './signed-only-switch-view'
import {
    endKeyChange,
    isListFrozen,
    checkSwitch,
    describeRefusedAdvice,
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
 * @param {{gateways: string[], challenge: string, signedOnly: (boolean|undefined), updateGateways: function(string[], boolean),
 * changeChallenge: function(string, boolean, string[], string=): Promise, reloadGateways: function, loadConfig: function, firstSetup: boolean, alwaysReveal: boolean}} props - changeChallenge:
 * switches the node to another challenge with the list it is given and shows the optional notice after it (the key change text by default), given by the main gateway page only; signedOnly: the node's
 * flag, undefined for a node that does not report it, which then gets no switch and no flag; reloadGateways: reads
 * the node's gateway state again and shows it, given by the main gateway page only; firstSetup: the list of the first
 * setup, where the node may not be in the cluster config yet; its script says which node version its gateways need, and
 * a gateway the orchestrator could not check because it does not know the node may be added without the check
 * @return {JSX.Element}
 */
export default function GatewayListView({
    gateways, challenge, signedOnly, updateGateways, changeChallenge, reloadGateways, loadConfig, firstSetup = false,
    alwaysReveal = false
}) {
    const [showEditor, setShowEditor] = useState(false)
    //both gateway keys; null while the wallet has not given them, false once it refused a signature
    const [keys, setKeys] = useState(null)
    //the next challenge of a key change that was started; null while none is
    const [nextChallenge, setNextChallenge] = useState(null)
    const mainPage = !firstSetup && !!changeChallenge
    const [gatewaysStatus, setGatewaysStatus] = useState({})
    //what the check says of each gateway: 'new', 'old' or null; and the list and keys that the last result of the check on view was for
    const [kinds, setKinds] = useState({})
    const [checkedFor, setCheckedFor] = useState(null)
    //the value the operator set on the switch by hand; undefined until then
    const [chosen, setChosen] = useState()
    const [savingSwitch, setSavingSwitch] = useState(false)
    //the list is being written (an add check, a removal, the save of the switch): no other writer changes it until that ends
    const [checking, setChecking] = useState(false)
    //a gateway to add is being checked; named addRunning because adding names the section of the render
    const [addRunning, setAddRunning] = useState(false)
    //the url of the gateway whose removal is running; null while none is
    const [removing, setRemoving] = useState(null)
    const checkRunning = useRef(false)
    //what a writer of the list reads when its check ends, seconds after the click
    const latest = useRef({})
    latest.current = {gateways, challenge, keys, updateGateways, signedOnly, mounted: true}
    const offer = useGatewayOffer(mainPage)
    //a challenge in a form the node and this page do not make: nothing is signed from it, so there are no keys, no
    //statuses and no change of the list
    const refused = typeof challenge === 'string' && !!challenge && !isSignableChallenge(challenge)

    const keyChangeState = {mainPage, gateways, offer, checking, open: !!nextChallenge, refused}
    //while a key change is open no gateway is added or removed, until it is cancelled or the switch is saved and the
    //list loaded again
    const frozen = isListFrozen(keyChangeState)
    const known = typeof signedOnly === 'boolean'
    const listKind = readListKind(gateways, kinds)
    //the switch waits for the first result of the check on view for the list that is shown
    const switchState = mainPage && !refused ?
        readSwitch({
            nodeValue: signedOnly,
            gateways,
            listKind,
            checking: isCheckPending({checkedFor, gateways, keys}),
            frozen,
            chosen
        }) :
        null
    //the value a save of the list carries when the node's flag is off and the check cannot tell: the one the switch shows
    const shownValue = shownSwitchValue(switchState, signedOnly)
    latest.current.shownValue = shownValue

    useEffect(() => () => {
        //a check that ends after the list is gone adds nothing
        latest.current = {}
    }, [])

    useEffect(() => {
        setKeys(null)
        if (!challenge || refused)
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
    }, [challenge, refused])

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
    //failed switch leaves it open and stored. The list is checked fresh at the switch with the keys of the next
    //challenge, the ones the node uses from then on: every gateway has to take them. The same check gives the flag of
    //the save for a node whose flag is off; with the flag on, the save carries true. The statuses of this check are not
    //shown on the page: they were made with keys the node does not use yet
    const applyChange = useCallback(async (newChallenge, newKeys, urls) => {
        const outcome = await checkSwitch({
            check: checkGatewaysForSwitch,
            gateways: urls,
            nextKeys: newKeys,
            shown: shownValue,
            known,
            nodeValue: signedOnly
        })
        if (outcome.refusal) {
            notify({type: 'error', message: outcome.refusal})
            throw new Error(outcome.refusal)
        }
        await changeChallenge(newChallenge, outcome.signedOnly, urls)
        endKeyChange(localStorage)
        if (latest.current.mounted)
            setNextChallenge(null)
    }, [changeChallenge, shownValue, known, signedOnly])

    //a node whose challenge the page does not sign and whose list is empty has no gateway to create again: one save of
    //the empty list with a new challenge. The lock is the one of an add or a remove
    const makeNewChallenge = useCallback(() => {
        confirm(challengeTexts.confirmNewChallenge)
            .then(async () => {
                if (checkRunning.current)
                    return
                checkRunning.current = true
                setChecking(true)
                try {
                    //a failure was shown by changeChallenge
                    await changeChallenge(makeChallenge(), flagForCheckedList({
                        gateways: [],
                        kinds: {},
                        shown: shownValue,
                        known,
                        nodeValue: signedOnly
                    }), [], challengeTexts.newChallengeSaved).catch(() => null)
                } finally {
                    checkRunning.current = false
                    if (latest.current.mounted)
                        setChecking(false)
                }
            }, () => null)
    }, [changeChallenge, shownValue, known, signedOnly])

    const finishEditing = useCallback(() => setShowEditor(false), [])
    //the list is locked, like for an add, from the end of the confirm until the save is done: the fresh check of the
    //remaining gateways (made only for a node whose flag is off), the read of the node's state and the save take
    //seconds, and no other writer of the list may run meanwhile
    const removeGateway = useCallback(gatewayToRemove => {
        confirm(`Remove ${gatewayToRemove} from the gateway list?`)
            .then(async () => {
                if (checkRunning.current)
                    return
                checkRunning.current = true
                setChecking(true)
                setRemoving(gatewayToRemove)
                try {
                    if (!latest.current.mounted)
                        return
                    const listBefore = latest.current.gateways
                    const newList = listWithoutGateway(listBefore, gatewayToRemove)
                    if (!newList) {
                        //the gateway is gone already: nothing else is removed in its place
                        notify({type: 'warning', message: changedElsewhereNotice})
                        return
                    }
                    const flag = await flagForListSave({
                        check: checkGateways,
                        gateways: newList,
                        keys: latest.current.keys,
                        shown: latest.current.shownValue,
                        known: typeof latest.current.signedOnly === 'boolean',
                        nodeValue: latest.current.signedOnly
                    })
                    //the page was left meanwhile: nothing is saved and no notice belongs to the page that is open now
                    if (!latest.current.mounted)
                        return
                    if (latest.current.gateways !== listBefore) {
                        notify({type: 'warning', message: changedElsewhereNotice})
                        return
                    }
                    await latest.current.updateGateways(newList, flag)
                    if (latest.current.mounted)
                        setShowEditor(false)
                } finally {
                    checkRunning.current = false
                    if (latest.current.mounted) {
                        setChecking(false)
                        setRemoving(null)
                    }
                }
            })
    }, [])

    const addGateway = useCallback(async gatewayToAdd => {
        //one check at a time, also for two presses that come before the next render
        if (checkRunning.current)
            return
        checkRunning.current = true
        setChecking(true)
        setAddRunning(true)
        //the check takes seconds: its result counts only for the challenge and the keys it was made with, and the
        //gateway joins the list as it is when the operator confirms
        const {challenge: checkedChallenge, keys: checkedKeys} = latest.current
        const isCurrent = () => latest.current.challenge === checkedChallenge && latest.current.keys === checkedKeys
        try {
            //a gateway is added only after the orchestrator has checked it: version 1.2.0 or later, created with the script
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
            const listBefore = latest.current.gateways
            const newList = listWithGateway(listBefore, gatewayToAdd, outcome)
            if (!newList)
                return
            const flag = await flagForListSave({
                check: checkGateways,
                gateways: newList,
                keys: checkedKeys,
                shown: latest.current.shownValue,
                known: typeof latest.current.signedOnly === 'boolean',
                nodeValue: latest.current.signedOnly
            })
            if (!isCurrent())
                return
            //a list that changed during the check is not overwritten by one built from the old list
            if (latest.current.gateways !== listBefore) {
                notify({type: 'warning', message: changedElsewhereNotice})
                return
            }
            await latest.current.updateGateways(newList, flag)
            if (latest.current.mounted)
                setShowEditor(false)
        } finally {
            checkRunning.current = false
            if (latest.current.mounted) {
                setChecking(false)
                setAddRunning(false)
            }
        }
    }, [firstSetup])

    useEffect(() => {
        if (!keys || !gateways)
            return
        //a result that comes after the list or the keys changed is dropped
        let current = true
        checkGateways(gateways, keys)
            .catch(e => {
                console.error(e)
                //a check that fails says nothing of any gateway
                return {statuses: {}, kinds: {}}
            })
            .then(({statuses, kinds}) => {
                if (!current)
                    return
                setGatewaysStatus(statuses)
                setKinds(kinds)
                setCheckedFor({gateways, keys})
            })
        return () => {
            current = false
        }
    }, [gateways, keys])

    //the operator's choice holds only for the value and the list it was made on
    useEffect(() => {
        setChosen(undefined)
    }, [signedOnly, gateways])

    const saveSwitch = useCallback(async () => {
        //the same lock as an add or a remove: nothing else writes the list while the switch is saved
        if (checkRunning.current)
            return
        checkRunning.current = true
        setChecking(true)
        setSavingSwitch(true)
        try {
            const decision = await decideSwitchSave({
                check: checkGateways,
                gateways,
                keys,
                shownKind: listKind,
                value: switchState.value
            })
            if (!latest.current.mounted)
                return
            if (!decision.save) {
                if (!decision.failed) {
                    setGatewaysStatus(decision.statuses)
                    setKinds(decision.kinds)
                }
                setChosen(undefined)
                notify({type: 'warning', message: decision.failed ? signedOnlyTexts.checkFailed : signedOnlyTexts.changed})
                return
            }
            if (latest.current.gateways !== gateways) {
                notify({type: 'warning', message: changedElsewhereNotice})
                return
            }
            await updateGateways(gateways, decision.signedOnly)
        } finally {
            checkRunning.current = false
            if (latest.current.mounted) {
                setSavingSwitch(false)
                setChecking(false)
            }
        }
    }, [gateways, keys, listKind, switchState, updateGateways])

    if (!gateways)
        return <div className="loader"/>

    let adding
    if (refused) {
        adding = <div className="segment warning space text-small">
            <div>{challengeTexts.refused}</div>
            <div>{describeRefusedAdvice({offer, gateways, frozen})}</div>
        </div>
    } else if (frozen) {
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
                                 checking={checking} adding={addRunning} onCancel={finishEditing} onAdd={addGateway}/>
    } else {
        adding = <div className="space"><a href="#" className="icon-add-circle" onClick={() => setShowEditor(true)}>Add gateway</a></div>
    }

    let keyChange = null
    const keyChangeShown = showKeyChange(keyChangeState)
    if (keyChangeShown === 'change') {
        keyChange = <ChangeKeyView key={nextChallenge} nextChallenge={nextChallenge} challenge={challenge} gateways={gateways}
                                   checking={checking}
                                   onApply={applyChange} onCancel={cancelChange}/>
    } else if (keyChangeShown === 'link') {
        keyChange = <div className="space"><a href="#" className="icon-key" onClick={startChange}>Change gateway key</a></div>
    } else if (keyChangeShown === 'newChallenge') {
        keyChange = <div className="space"><a href="#" className="icon-key" onClick={makeNewChallenge}>{challengeTexts.newChallengeLink}</a></div>
    }

    return <>
        {!gateways.length ?
            //no upload while a check runs: it would replace the list and the challenge under the check
            (checking ? null : <GatewayConfigLoader loadConfig={loadConfig}/>) :
            <ul className="space">
                {gateways.map(gateway =>
                    <GatewayRecord key={gateway} gateway={gateway} onRemove={checking || frozen || refused ? null : removeGateway}
                                   offer={offer} status={refused ? undefined : gatewaysStatus[gateway]} alwaysReveal={alwaysReveal}
                                   removing={removing === gateway}/>)}
            </ul>}
        <hr className="space"/>
        {!!switchState && <SignedOnlySwitchView state={switchState} texts={signedOnlyTexts} saving={savingSwitch} locked={checking}
                                                onChange={setChosen} onSave={saveSwitch}/>}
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

function GatewayRecord({gateway, status, offer, onRemove, alwaysReveal, removing}) {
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
        {!!onRemove && <a href="#" className="icon-cancel" title="Remove gateway from configuration" onClick={() => onRemove(gateway)}/>}
        {removing && <span className="text-small dimmed"> removing…</span>}&emsp;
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
            const upload = readUploadedGateways(e.target.result)
            if (upload.refusal)
                return notify({type: 'warning', message: upload.refusal})
            if (upload.warning)
                notify({type: 'warning', message: upload.warning})
            loadConfig({gateways: upload.gateways, challenge: upload.challenge})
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
