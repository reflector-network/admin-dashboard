import React, {useCallback, useEffect, useState} from 'react'
import {navigation} from '@stellar-expert/ui-framework'
import {Button, CodeBlock, UtcTimestamp} from '@stellar-expert/ui-framework'
import {getCurrentConfig, postApi} from '../../api/interface'
import clientStatus from '../../state/client-status'
import invocationFormatter from '../util/invocation-formatter'
import DialogView from './dialog-view'
import {buildVoteBody, readVotePanels} from './update-vote-state.mjs'

const configRefreshInterval = 30//30 seconds

const ownVoteText = {
    update: {
        approved: 'You approved this update',
        rejected: 'You rejected this update'
    },
    current: {
        rejected: 'You rejected this config'
    }
}

const acceptedText = {
    update: 'Your vote has been accepted',
    current: 'Your approval has been accepted'
}

function VoteAction({panel, action, onAction}) {
    const run = useCallback(() => onAction(panel, action), [panel, action, onAction])
    return <Button className="button-clear" onClick={run}>{action.label}</Button>
}

function VotePanel({panel, onAction, onShowConfig}) {
    const showConfig = useCallback(() => onShowConfig(panel), [panel, onShowConfig])
    const isUpdate = panel.kind === 'update'
    return <>
        <div className="segment warning">
            <div className="request-notification row row-center">
                <div className="column column-66">
                    <h3>{panel.title} <a className="icon-open-new-window" onClick={showConfig}/></h3>
                    <div className="dimmed">
                        {isUpdate ? (panel.update.description || 'Without description') : null}
                        <div className="text-tiny micro-space">
                            {panel.statusText}
                            {!!panel.ownVote && <>. {ownVoteText[panel.kind][panel.ownVote]}</>}
                        </div>
                        {isUpdate ? <div className="text-tiny micro-space">
                            Expiration date:&nbsp;
                            <UtcTimestamp date={panel.update.expirationDate}/>
                        </div> : null}
                    </div>
                </div>
                <div className="column column-33">
                    {panel.actions.map(action => <VoteAction key={action.label} panel={panel} action={action} onAction={onAction}/>)}
                </div>
            </div>
        </div>
        <div className="space"/>
    </>
}

export default function UpdateRequestVotingView({configuration}) {
    const [actualConfig, setActualConfig] = useState(configuration)
    const [shownPanel, setShownPanel] = useState(null)
    const [confirming, setConfirming] = useState(null)
    const panels = readVotePanels(actualConfig, clientStatus.clientPublicKey)
    const readonlyConfigProperties = invocationFormatter(shownPanel?.update?.config || {}, 1)

    useEffect(() => {
        setActualConfig(configuration)
        const refreshConfig = setInterval(() => {
            getCurrentConfig()
                .then(res => {
                    if (res.error)
                        throw new Error(res.error)
                    setActualConfig(res)
                })
                .catch(error => console.error(error))
        }, configRefreshInterval * 1000)
        return () => clearInterval(refreshConfig)
    }, [configuration])

    //a vote on an update that is already scheduled carries its stored timestamp, which the envelope keeps
    const vote = useCallback(async (panel, reject) => {
        const signature = await clientStatus.createSignature(panel.update.config, reject)

        postApi('config', buildVoteBody(panel, signature))
            .then(res => {
                if (res.error)
                    throw new Error(res.error)
                //reload configuration after update
                navigation.updateQuery({reload: 1})
                notify({type: 'success', message: acceptedText[panel.kind]})
            })
            .catch(error => notify({type: 'error', message: error?.message || 'Failed to vote'}))
    }, [])

    const runAction = useCallback((panel, action) => {
        if (action.confirm)
            return setConfirming({panel, action})
        vote(panel, action.reject)
    }, [vote])

    const confirmAction = useCallback(() => {
        const {panel, action} = confirming
        setConfirming(null)
        vote(panel, action.reject)
    }, [confirming, vote])

    const cancelAction = useCallback(() => setConfirming(null), [])

    const closeConfig = useCallback(() => setShownPanel(null), [])

    const showChanges = useCallback(() => {
        navigation.navigate('/?section=upgrade')
        setShownPanel(null)
    }, [])

    if (!panels.length)
        return <></>

    return <>
        {panels.map(panel => <VotePanel key={panel.kind} panel={panel} onAction={runAction} onShowConfig={setShownPanel}/>)}
        <DialogView dialogOpen={!!confirming} smaller>
            <h3>{confirming?.action.label} the update</h3>
            <hr className="flare"/>
            <div className="space">{confirming?.action.confirm}</div>
            <div className="row space">
                <div className="column column-50">
                    <Button block onClick={confirmAction}>{confirming?.action.label}</Button>
                </div>
                <div className="column column-50">
                    <Button block outline onClick={cancelAction}>Cancel</Button>
                </div>
            </div>
        </DialogView>
        <DialogView dialogOpen={!!shownPanel}>
            <div>
                <h3>Quorum configuration file</h3>
                <hr className="flare"/>
                <div className="space">
                    <CodeBlock className="result" style={{height: '50vh'}} lang="js">{readonlyConfigProperties}</CodeBlock>
                </div>
            </div>
            <div className="row space">
                <div className="column column-25 column-offset-50">
                    {(shownPanel?.kind === 'update' && !!actualConfig.currentConfig && !!actualConfig.pendingConfig) &&
                        <Button block onClick={showChanges}>View changes</Button>}
                </div>
                <div className="column column-25">
                    <Button block onClick={closeConfig}>Close</Button>
                </div>
            </div>
        </DialogView>
    </>
}
