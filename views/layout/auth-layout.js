import React, {useCallback, useEffect, useState} from 'react'
import {Button} from '@stellar-expert/ui-framework'
import {checkAlbedoSession, dropSession, requestAlbedoSession, retrieveAlbedoSession} from '../../providers/albedo-provider'
import {getNodePublicKeys, openApiSession} from '../../api/interface'
import {useClientStatus} from '../../state/client-status-hooks'
import SimplePageLayout from './simple-page-layout'

//Albedo cannot sign right after it has given its grant: a signature asked for at once never comes back. The login is
//the first signature after "Authorize", so it waits this long; a grant found at page load is old enough already
const freshGrantSettleTime = 300

export default function AuthLayout({children, skipClusterValidation = false}) {
    const clientStatus = useClientStatus()
    const [authorized, setAuthorized] = useState(null)
    const [sessionLoading, setSessionLoading] = useState(true)
    const [inProgress, setInProgress] = useState(false)

    const establishSession = useCallback(async function (authPubkey, freshGrant = false) {
        setInProgress(true)
        try {
            if (!skipClusterValidation) {
                const allNodePubkeys = await getNodePublicKeys()
                if (!(allNodePubkeys && allNodePubkeys.indexOf(authPubkey) >= 0)) {
                    dropSession(authPubkey)
                    throw new Error('Please check the key you are using to log in.')
                }
            }
            clientStatus.setNodePubkey(authPubkey)
            clientStatus.setHasSession(true)
            if (!skipClusterValidation) {
                if (freshGrant) {
                    await new Promise(resolve => setTimeout(resolve, freshGrantSettleTime))
                }
                await openApiSession()
            }
            setTimeout(() => {
                setInProgress(false)
                setAuthorized(true)
                setSessionLoading(false)
            }, 100)
        } catch (e) {
            setInProgress(false)
            setAuthorized(false)
            notify({type: 'error', message: 'Authorization failed. ' + (e?.message || e?.error?.message || '')})
            setSessionLoading(false)
        }
    }, [setAuthorized, setInProgress])

    const authorize = useCallback(() => {
        let authPubkey = null
        requestAlbedoSession()
            .then(pubkey => {
                if (!pubkey)
                    throw new Error('Public key is invalid.')
                authPubkey = pubkey
                return establishSession(pubkey, true)
            })
    }, [establishSession, requestAlbedoSession])

    useEffect(() => {
        retrieveAlbedoSession()
            .then(pubkey => {
                if (checkAlbedoSession(pubkey)) {
                    establishSession(pubkey)
                } else {
                    setSessionLoading(false)
                }
            })
    }, [authorize, establishSession, retrieveAlbedoSession])

    if (sessionLoading)
        return <div className="loader"/>

    if (!authorized || !clientStatus.hasSession)
        return <SimplePageLayout title="Authorization">
            <div className="text-center">
                Please authorize Albedo to cryptographically sign<br/>server requests on behalf of your Reflector node
                <div className="space">
                    {!inProgress ?
                        <Button onClick={authorize} style={{width: '50%'}}>Authorize</Button> :
                        <div className="loader inline"/>
                    }
                </div>
            </div>
        </SimplePageLayout>

    return <>{children}</>
}