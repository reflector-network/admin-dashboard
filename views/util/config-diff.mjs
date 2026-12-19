import {diffLines} from 'diff'
import {toSortedJson} from './sorted-json.mjs'

async function fingerprint(value) {
    const source = typeof value === 'string' ? value : JSON.stringify(value)
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
    const hex = Array.from(new Uint8Array(digest).slice(0, 4), b => b.toString(16).padStart(2, '0')).join('')
    return 'fingerprint:' + hex
}

/**
 * Print a config as sorted JSON; the cluster key is replaced with a fingerprint of it.
 * @param {{}|null|undefined} config
 * @return {Promise<String>}
 */
export async function configToDiffText(config) {
    if (config === null || config === undefined)
        return ''
    let printed = config
    if (typeof config === 'object' && config.clusterSecret !== undefined) {
        printed = {...config, clusterSecret: await fingerprint(config.clusterSecret)}
    }
    return toSortedJson(printed, 2)
}

function splitLines(value) {
    const text = value.endsWith('\n') ? value.slice(0, -1) : value
    return text.split('\n')
}

/**
 * Compare two texts line by line.
 * @param {String} beforeText
 * @param {String} afterText
 * @param {Number} [context] - unchanged lines kept next to each change
 * @return {({kind: 'line', sign: String, oldNo: Number|null, newNo: Number|null, text: String}|{kind: 'fold', count: Number, lines: Array})[]}
 */
export function buildDiffRows(beforeText, afterText, context = 3) {
    if (beforeText === afterText)
        return []
    const withNewline = text => text === '' ? '' : text + '\n'
    const lines = []
    let oldNo = 1
    let newNo = 1
    for (const part of diffLines(withNewline(beforeText), withNewline(afterText))) {
        for (const text of splitLines(part.value)) {
            if (part.added) {
                lines.push({kind: 'line', sign: '+', oldNo: null, newNo: newNo++, text})
            } else if (part.removed) {
                lines.push({kind: 'line', sign: '-', oldNo: oldNo++, newNo: null, text})
            } else {
                lines.push({kind: 'line', sign: ' ', oldNo: oldNo++, newNo: newNo++, text})
            }
        }
    }

    const rows = []
    let i = 0
    while (i < lines.length) {
        if (lines[i].sign !== ' ') {
            rows.push(lines[i++])
            continue
        }
        let end = i
        while (end < lines.length && lines[end].sign === ' ') end++
        const run = lines.slice(i, end)
        const isFirst = i === 0
        const isLast = end === lines.length
        const keepHead = isFirst ? 0 : context
        const keepTail = isLast ? 0 : context
        if (run.length > keepHead + keepTail && run.length > (isFirst || isLast ? context : 2 * context)) {
            const folded = run.slice(keepHead, run.length - keepTail)
            rows.push(...run.slice(0, keepHead), {kind: 'fold', count: folded.length, lines: folded}, ...run.slice(run.length - keepTail))
        } else {
            rows.push(...run)
        }
        i = end
    }
    return rows
}

/**
 * The rows to draw: every line when all are shown, otherwise the rows without their folded unchanged lines, which leave
 * no row in their place
 * @param {Array} rows - rows of buildDiffRows
 * @param {Boolean} showAll - whether the folded unchanged lines are shown
 * @return {Array<Object>} rows of kind 'line' only
 */
export function visibleDiffRows(rows, showAll) {
    return rows.flatMap(row => (row.kind === 'fold' ? (showAll ? row.lines : []) : [row]))
}

/**
 * @param {Array} rows - rows of buildDiffRows
 * @return {Boolean} whether any unchanged lines are folded, so there is something to show or hide
 */
export function hasHiddenLines(rows) {
    return rows.some(row => row.kind === 'fold')
}

/**
 * @param {{}} changed
 * @param {{}} current
 * @return {Boolean}
 */
export function hasConfigChanges(changed, current) {
    return toSortedJson(changed) !== toSortedJson(current)
}
