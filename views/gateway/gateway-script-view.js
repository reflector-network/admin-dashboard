import React from 'react'
import {CodeBlock, CopyToClipboard} from '@stellar-expert/ui-framework'
import {formatCloudInit} from './gateway-script.mjs'

/**
 * The cloud-init script for a gateway, with the fields it is built from
 * @param {{keys: string[], port: string, onPortChange: function}} props - the validation key (or the new and the old
 * one while a key is being changed) and the port to publish
 */
export default function GatewayScriptView({keys, port, onPortChange}) {
    const cloudInit = formatCloudInit({keys, port})

    return <>
        <div className="row">
            <div className="column column-20">
                <label>Port</label>
                <input type="text" value={port} onChange={onPortChange}/>
            </div>
        </div>
        {cloudInit ?
            <div className="relative">
                <CodeBlock lang="plain">{cloudInit}</CodeBlock>
                <div style={{position: 'absolute', top: '0.2em', right: '0.1em', fontSize: '1.4em'}}>
                    <CopyToClipboard text={cloudInit} title="Copy cloud-init script to clipboard"/>
                </div>
            </div> :
            <div className="segment warning space text-small">
                Enter a port to get the script.
            </div>}
    </>
}
