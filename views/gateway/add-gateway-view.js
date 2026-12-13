import React, {useCallback, useState} from 'react'
import {Button} from '@stellar-expert/ui-framework'
import GatewayScriptView from './gateway-script-view'

/**
 * The script that creates a gateway, and the form that adds one
 * @param {{keys: {validationKey: string, signingKey: string}, scriptNote: string, checking: boolean, adding: boolean,
 * gateways: string[], onAdd: function, onCancel: function}} props - the node's gateway keys, of which the script carries
 * key 2 only; a sentence to show under the script; checking: the list is being written (a gateway to add is being
 * checked, a gateway is being removed, or the switch is being saved); the form takes no gateway meanwhile; adding: a
 * gateway to add is being checked, which the Add button shows
 * @return {JSX.Element}
 */
export default function AddGatewayView({keys, scriptNote, checking = false, adding = false, gateways, onAdd, onCancel}) {
    const [ip, setIp] = useState('')
    const [port, setPort] = useState(sessionStorage.getItem('gateway-port') || '8080') //65,535

    const changeIp = useCallback(e => setIp(e.target.value.replace(/[^\d.]/g, '')), [])
    const changePort = useCallback(e => {
        const port = e.target.value.replace(/\D/g, '')
        setPort(port)
        sessionStorage.setItem('gateway-port', port)
    }, [])

    function add() {
        //neither the button nor Enter starts a second check while one runs
        if (checking)
            return
        const ipParts = ip.split('.').map(p => parseInt(p, 10))
        if (ipParts.length !== 4 || ipParts.some(p => isNaN(p) || p < 0 || p > 255))
            return notify({type: 'warning', message: 'Invalid IP address'})
        const parsedPort = parseInt(port, 10)
        if (!parsedPort || parsedPort < 1 || parsedPort > 65535)
            return notify({type: 'warning', message: 'Invalid server port number'})
        const newGatewayAddress = `http://${ip}:${port}`
        if (gateways.includes(newGatewayAddress))
            return notify({type: 'warning', message: 'Gateway with the same address has been already registered'})

        onAdd(newGatewayAddress)
    }

    function onKeyDown(e) {
        if (e.key === 'Enter') {
            add()
        }
    }

    if (!keys)
        return <div className="loader"/>

    return <div className="space">
        <hr/>
        <h3>Cloud-init config script</h3>
        <div className="dimmed text-tiny">
            <p>
                Use this config script to deploy gateway instances. Cloud-init format is widely supported by the majority of cloud providers
                and automation tools, like Terraform. There are no specific requirements for the hardware.
                The machine or a virtual server must have at least 1GB of RAM and a dedicated public IP.
                Any basic image with Docker installed should be sufficient.
            </p>
            <p>
                Please DO NOT deploy gateways in United States or sanctioned jurisdictions because many crypto platforms block incoming
                API requests from such countries.
            </p>
        </div>
        <GatewayScriptView keys={[keys.signingKey]} port={port} onPortChange={changePort}/>
        {!!scriptNote && <p className="dimmed text-tiny">{scriptNote}</p>}
        <h3>Add gateway server</h3>
        <p className="dimmed text-tiny">
            Deploy new server or cloud instance following the instructions above, then copy-paste IP address here to register new gateway
            with the port of the script. The orchestrator checks the gateway before it is added: it has to run version 1.2.0 or
            later and be created with this script.
            At least 4 gateways required for the reliable node operation.
        </p>
        <div className="row">
            <div className="column column-60">
                <label>IP address</label>
                <input type="text" value={ip} onChange={changeIp} onKeyDown={onKeyDown}/>
            </div>
            <div className="column column-40">
                <label>Port</label>
                <input type="text" value={port} onChange={changePort} onKeyDown={onKeyDown}/>
            </div>
        </div>
        <hr/>
        <div className="row space">
            <div className="column column-50">
                <Button outline block disabled={checking} onClick={onCancel}>Cancel</Button>
            </div>
            <div className="column column-50">
                <Button block disabled={checking} loading={adding} onClick={add}>Add</Button>
            </div>
        </div>
    </div>
}
