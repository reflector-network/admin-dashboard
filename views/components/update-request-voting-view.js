import React, {useCallback, useEffect, useRef, useState} from 'react'
import {navigation} from '@stellar-expert/ui-framework'
import {Button, CodeBlock, UtcTimestamp} from '@stellar-expert/ui-framework'
import {postApi} from '../../api/interface'
import clientStatus from '../../state/client-status'
import invocationFormatter from '../util/invocation-formatter'
import {computeConfigHash} from '../util/config-identity.mjs'
import ConfigDiffView from './config-diff-view'
import DialogView from './dialog-view'
import useVoteChecks from './use-vote-checks'
import {allSectionsDrawn, buildVoteBody, framesPanel, panelKindsFor, readPanelView, readVotePanels, showsChecks} from './update-vote-state.mjs'
import {canVote, configOf, initialGateState, nextPanelGate, showLatest} from './review-gate.mjs'

const panelTitle = {
    current: 'Current cluster configuration needs your approval',
    update: 'Node configuration update request'
}

const noticeText = {
    changed: 'This proposal changed since you opened it',
    gone: 'This proposal is no longer open: it was withdrawn, rejected or applied'
}

const checkingText = 'The page is checking the latest votes; try again in a moment.'

const noticeButton = {
    changed: 'Show the new proposal',
    gone: 'Close'
}

const ownVoteText = {
    update: {
        approved: 'You approved this update',
        rejected: 'You rejected this update'
    },
    current: {
        rejected: 'You rejected this config'
    }
}

//shown when a majority of the current config's node set has not approved it
const warningText = {
    current: 'A majority of this config\'s node set has not approved it. This is normal for a while after a node set change; otherwise do not approve it. Check every change below before you approve.',
    update: 'The current config is not approved by a majority of its node set, so this update cannot be voted on here.'
}

const acceptedText = {
    update: 'Your vote has been accepted',
    current: 'Your approval has been accepted'
}

function VoteAction({panel, action, onAction}) {
    const run = useCallback(() => onAction(panel, action), [panel, action, onAction])
    return <Button className="button-clear" onClick={run}>{action.label}</Button>
}

function PanelSection({section, onDrawn, onTitleClick}) {
    const reportDrawn = useCallback(isDrawn => onDrawn(section.title, isDrawn), [section.title, onDrawn])
    const approvedAt = section.approvedAt !== null ?
        <div>You approved the earlier config on <UtcTimestamp date={section.approvedAt}/></div> :
        null
    const note = (section.note || approvedAt) ? <>{section.note}{approvedAt}</> : null
    return <div className="space">
        <div><strong>{onTitleClick ? <a onClick={onTitleClick}>{section.title}</a> : section.title}</strong></div>
        <ConfigDiffView before={section.before} after={section.after} note={note} emptyText={section.emptyText} onReady={reportDrawn}/>
    </div>
}

//drawn only while the checks of one copy are ready, so its sections keep their content while it is shown
function PanelChecks({panel, checks, canAct, onAction, onTitleClick}) {
    const view = readPanelView(panel, checks)
    //by section title: a renamed section starts as not drawn
    const [drawn, setDrawn] = useState({})
    const setSectionDrawn = useCallback((title, isDrawn) =>
        setDrawn(prev => (prev[title] === isDrawn ? prev : {...prev, [title]: isDrawn})), [])
    //an action signs a vote, so it is offered only once every difference in the panel is drawn
    const allDrawn = allSectionsDrawn(view.sections, drawn)
    return <>
        {!!view.warning && <div className="space color-danger">{warningText[panel.kind]}</div>}
        <div className="micro-space text-small dimmed">{view.approvalText}</div>
        {view.sections.map(section =>
            <PanelSection key={section.title} section={section} onDrawn={setSectionDrawn} onTitleClick={onTitleClick}/>)}
        {!!canAct && !!allDrawn && view.actions.length > 0 && <div className="request-notification space">
            <div>
                {view.actions.map(action => <VoteAction key={action.label} panel={panel} action={action} onAction={onAction}/>)}
            </div>
        </div>}
    </>
}

function GateNotice({kind, notice, onAcknowledge}) {
    const acknowledge = useCallback(() => onAcknowledge(kind), [kind, onAcknowledge])
    return <div className="space">
        <div className="color-danger">{noticeText[notice]}</div>
        <div className="space">
            <Button className="button-clear" onClick={acknowledge}>{noticeButton[notice]}</Button>
        </div>
    </div>
}

function VotePanel({place, kind, panel, gate, copyHash, checks, onAction, onShowConfig, onAcknowledge}) {
    const showConfig = useCallback(() => onShowConfig(kind), [kind, onShowConfig])
    const openSection = useCallback(() => navigation.navigate('/?section=upgrade'), [])
    const isUpdate = kind === 'update'
    let checked
    if (!showsChecks(place, kind)) {
        //the banner's summary: the update is checked, drawn and voted on in the pending update section only
        checked = <div className="space"><a onClick={openSection}>Open the pending update</a></div>
    } else if (gate.notice) {
        checked = <GateNotice kind={kind} notice={gate.notice} onAcknowledge={onAcknowledge}/>
    } else if (checks.error !== null) {
        checked = <div className="space color-danger text-small">
            The config could not be checked, so it cannot be signed here. Reload the page to try again.
            <div className="dimmed">{checks.error}</div>
        </div>
    } else if (!checks.ready) {
        checked = <div className="space dimmed text-small">Checking the config…</div>
    } else {
        //without the panel's own title, the section title opens the config file, as the title's icon does in the banner
        checked = <PanelChecks key={gate.shownHash} panel={panel} checks={checks} canAct={canVote(gate, copyHash)} onAction={onAction}
                               onTitleClick={framesPanel(place) ? null : showConfig}/>
    }
    const details = !!panel && <div className="dimmed">
        {isUpdate ? (panel.update.description || 'Without description') : null}
        <div className="text-tiny micro-space">
            {panel.statusText}
            {!!panel.ownVote && <>. {ownVoteText[kind][panel.ownVote]}</>}
        </div>
        {isUpdate ? <div className="text-tiny micro-space">
            Expiration date:&nbsp;
            <UtcTimestamp date={panel.update.expirationDate}/>
        </div> : null}
    </div>
    //inside the pending update section, which has its own frame and title
    if (!framesPanel(place))
        return <div>
            {details}
            {checked}
        </div>
    return <>
        <div className="segment warning">
            <h3>{panelTitle[kind]} {!!panel && <a className="icon-open-new-window" onClick={showConfig}/>}</h3>
            {details}
            {checked}
        </div>
        <div className="space"/>
    </>
}

function ConfigHashView({config}) {
    const [hash, setHash] = useState(null)

    useEffect(() => {
        let cancelled = false
        setHash(null)
        computeConfigHash(config)
            .then(value => {
                if (!cancelled)
                    setHash(value)
            })
            .catch(e => {
                console.error(e)
                if (!cancelled)
                    setHash('(the hash could not be computed)')
            })
        return () => {
            cancelled = true
        }
    }, [config])

    return <div className="space text-small">
        Hash: <span style={{fontFamily: 'monospace', wordBreak: 'break-all'}}>{hash ?? '…'}</span>
    </div>
}

//the page's copy is the only one: the panels, their votes and the file dialog all read from it
export default function UpdateRequestVotingView({configuration, place = 'banner'}) {
    const [gates, setGates] = useState({current: initialGateState, update: initialGateState})
    const [shownKind, setShownKind] = useState(null)
    const [confirming, setConfirming] = useState(null)
    const publicKey = clientStatus.clientPublicKey
    const panels = readVotePanels(configuration, publicKey)
    const checks = useVoteChecks(configuration, publicKey)

    //a hash is the page's own hash of this copy, known once the hook has computed it
    const hasPanel = {
        current: panels.some(panel => panel.kind === 'current'),
        update: panels.some(panel => panel.kind === 'update')
    }
    const copyHashes = {current: checks.hashes.current, update: checks.hashes.pending}
    const gateNow = {
        current: checks.hashesReady ? nextPanelGate('current', gates.current, copyHashes.current, hasPanel.current) : gates.current,
        update: checks.hashesReady ? nextPanelGate('update', gates.update, copyHashes.update, hasPanel.update) : gates.update
    }
    //what a click reads: the copy, its hashes and the gates as drawn now
    const latest = useRef(null)
    latest.current = {configuration, publicKey, copyHashes, gateNow, settled: checks.settled}

    useEffect(() => {
        setGates(prev => (prev.current === gateNow.current && prev.update === gateNow.update) ? prev : gateNow)
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gateNow.current, gateNow.update])

    //a vote signs the config the panel shows, read from the copy at the click, or nothing
    const vote = useCallback(async (kind, reject) => {
        const {configuration: copy, publicKey: key, copyHashes: hashes, gateNow: gate, settled} = latest.current
        const envelope = configOf(copy, kind)
        const panel = readVotePanels(copy, key).find(p => p.kind === kind)
        //the checks must be complete for this exact copy
        if (!settled) {
            notify({type: 'error', message: noticeText[gate[kind].notice] || checkingText})
            return
        }
        if (!envelope || !panel || panel.update !== envelope || !canVote(gate[kind], hashes[kind])) {
            notify({type: 'error', message: noticeText[gate[kind].notice] || checkingText})
            return
        }
        const signature = await clientStatus.createSignature(envelope.config, reject)

        postApi('config', buildVoteBody(panel, signature))
            .then(res => {
                if (res.error)
                    throw new Error(res.error)
                //reload configuration after update
                navigation.updateQuery({reload: 1})
                notify({type: 'success', message: acceptedText[kind]})
            })
            .catch(error => notify({type: 'error', message: error?.message || 'Failed to vote'}))
    }, [])

    const runAction = useCallback((panel, action) => {
        if (action.confirm)
            return setConfirming({kind: panel.kind, action})
        vote(panel.kind, action.reject)
    }, [vote])

    const confirmAction = useCallback(() => {
        const {kind, action} = confirming
        setConfirming(null)
        vote(kind, action.reject)
    }, [confirming, vote])

    const cancelAction = useCallback(() => setConfirming(null), [])

    const acknowledge = useCallback(kind => setGates(prev => {
        const base = latest.current.gateNow
        return {...prev, [kind]: showLatest(base[kind])}
    }), [])

    const closeConfig = useCallback(() => setShownKind(null), [])

    const showChanges = useCallback(() => {
        navigation.navigate('/?section=upgrade')
        setShownKind(null)
    }, [])

    //a dialog of a proposal that changed is closed; the panel says why
    const confirmingNotice = confirming ? gateNow[confirming.kind].notice : null
    const shownNotice = shownKind ? gateNow[shownKind].notice : null
    useEffect(() => {
        if (confirmingNotice)
            setConfirming(null)
    }, [confirmingNotice])
    useEffect(() => {
        if (shownNotice)
            setShownKind(null)
    }, [shownNotice])

    //a withdrawn proposal keeps its panel for the notice where the panel is checked; a summary shows only an open one
    const shownKinds = panelKindsFor(place).filter(kind => panels.some(panel => panel.kind === kind) ||
        (gateNow[kind].notice === 'gone' && showsChecks(place, kind)))
    if (!shownKinds.length)
        return <></>

    const shownConfig = shownKind && !shownNotice ? configOf(configuration, shownKind)?.config : null
    const readonlyConfigProperties = invocationFormatter(shownConfig || {}, 1)
    const confirmed = confirming && !confirmingNotice ? confirming : null

    return <>
        {shownKinds.map(kind => <VotePanel key={kind}
                                           place={place}
                                           kind={kind}
                                           panel={panels.find(panel => panel.kind === kind)}
                                           gate={gateNow[kind]}
                                           copyHash={copyHashes[kind]}
                                           checks={checks}
                                           onAction={runAction}
                                           onShowConfig={setShownKind}
                                           onAcknowledge={acknowledge}/>)}
        <DialogView dialogOpen={!!confirmed} smaller>
            <h3>{confirmed?.action.label} the update</h3>
            <hr className="flare"/>
            <div className="space">{confirmed?.action.confirm}</div>
            <div className="row space">
                <div className="column column-50">
                    <Button block onClick={confirmAction}>{confirmed?.action.label}</Button>
                </div>
                <div className="column column-50">
                    <Button block outline onClick={cancelAction}>Cancel</Button>
                </div>
            </div>
        </DialogView>
        <DialogView dialogOpen={!!shownConfig}>
            <div>
                <h3>Quorum configuration file</h3>
                <hr className="flare"/>
                {!!shownConfig && <ConfigHashView config={shownConfig}/>}
                <div className="space">
                    <CodeBlock className="result" style={{height: '50vh'}} lang="js">{readonlyConfigProperties}</CodeBlock>
                </div>
            </div>
            <div className="row space">
                <div className="column column-25 column-offset-50">
                    {(shownKind === 'update' && !!configOf(configuration, 'current') && !!configOf(configuration, 'update')) &&
                        <Button block onClick={showChanges}>View changes</Button>}
                </div>
                <div className="column column-25">
                    <Button block onClick={closeConfig}>Close</Button>
                </div>
            </div>
        </DialogView>
    </>
}
