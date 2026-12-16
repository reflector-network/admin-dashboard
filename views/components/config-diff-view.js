import React, {useCallback, useEffect, useRef, useState} from 'react'
import {buildDiffRows, configToDiffText} from '../util/config-diff.mjs'
import {computeConfigHash} from '../util/config-identity.mjs'
import {toSortedJson} from '../util/sorted-json.mjs'

const rowStyles = {
    '-': {background: 'rgba(220, 53, 69, 0.18)'},
    '+': {background: 'rgba(40, 167, 69, 0.18)'},
    ' ': {}
}
const numberStyle = {display: 'inline-block', width: '3.5em', textAlign: 'right', paddingRight: '0.5em', userSelect: 'none', opacity: 0.6}

function LineRow({row}) {
    return <div style={{...rowStyles[row.sign], whiteSpace: 'pre', paddingRight: '0.5em'}}>
        <span style={numberStyle}>{row.oldNo}</span>
        <span style={numberStyle}>{row.newNo}</span>
        <span style={{display: 'inline-block', width: '1.5em', userSelect: 'none'}}>{row.sign}</span>
        <span>{row.text}</span>
    </div>
}

function FoldRow({row}) {
    const [isOpen, setIsOpen] = useState(false)
    const open = useCallback(() => setIsOpen(true), [])
    if (isOpen)
        return <>{row.lines.map((line, i) => <LineRow key={i} row={line}/>)}</>
    return <div className="dimmed" style={{cursor: 'pointer', padding: '0.2em 0 0.2em 8.5em'}} onClick={open}>
        … {row.count} unchanged lines
    </div>
}

const hashStyle = {fontFamily: 'monospace', wordBreak: 'break-all'}

/**
 * Line diff of two configs, under the page's own hash of each. Every value is rendered as React text.
 * @param {{}|null} before - the current config; null shows every line as added
 * @param {{}} after - the config to sign
 * @param {*} [note] - text shown above the difference
 * @param {string} [emptyText] - shown when the two configs do not differ
 * @param {function(Boolean)} [onReady] - called with false while the difference is built or when it failed, true once it is shown
 */
export default function ConfigDiffView({before, after, note, emptyText = 'This proposal does not differ from the current config.', onReady}) {
    const [drawn, setDrawn] = useState(null)
    const [error, setError] = useState(null)
    const onReadyRef = useRef(onReady)
    onReadyRef.current = onReady
    //the forms change their config in place, so the object identity alone does not show a change
    const beforeKey = toSortedJson(before)
    const afterKey = toSortedJson(after)

    useEffect(() => {
        let cancelled = false
        //never keep an old difference on screen while the new one is built
        setDrawn(null)
        setError(null)
        onReadyRef.current?.(false)
        const hasBefore = before !== null && before !== undefined
        Promise.all([
            configToDiffText(before),
            configToDiffText(after),
            hasBefore ? computeConfigHash(before) : null,
            computeConfigHash(after)
        ])
            .then(([beforeText, afterText, beforeHash, afterHash]) => {
                if (cancelled)
                    return
                setDrawn({rows: buildDiffRows(beforeText, afterText), beforeHash, afterHash})
                onReadyRef.current?.(true)
            })
            .catch(e => {
                console.error(e)
                if (cancelled)
                    return
                setError(e?.message || String(e))
                onReadyRef.current?.(false)
            })
        return () => {
            cancelled = true
        }
        //eslint-disable-next-line react-hooks/exhaustive-deps
    }, [beforeKey, afterKey])

    if (error !== null)
        return <div className="space color-danger text-small">
            The difference could not be shown, so this config cannot be signed here.
            <div className="dimmed">{error}</div>
        </div>
    if (!drawn)
        return null
    const {rows, beforeHash, afterHash} = drawn
    return <div className="space">
        <div className="text-tiny dimmed micro-space">
            from {beforeHash === null ? '(none)' : <span style={hashStyle}>{beforeHash}</span>} to <span style={hashStyle}>{afterHash}</span>
        </div>
        {!!note && <div className="text-small dimmed micro-space">{note}</div>}
        {rows.length ?
            <div style={{fontFamily: 'monospace', fontSize: '0.8em', overflowX: 'auto', border: '1px solid rgba(128, 128, 128, 0.3)'}}>
                {rows.map((row, i) => row.kind === 'fold' ?
                    <FoldRow key={i} row={row}/> :
                    <LineRow key={i} row={row}/>)}
            </div> :
            <div className="dimmed text-small">{emptyText}</div>}
    </div>
}
