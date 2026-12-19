//statuses of an entry that was the cluster's config: applied, or applied and later replaced
const appliedStatuses = new Set(['applied', 'replaced'])

/**
 * The entry whose config was current just before a history entry: the first applied or replaced entry after it in the
 * history, which comes newest first
 * @param {{id: string, status: string}[]} entries - history entries, newest first, from the first page on
 * @param {string} entryId - id of the entry to compare
 * @param {boolean} complete - whether the entries hold the whole history
 * @return {{state: 'found', before: object}|{state: 'none'}|{state: 'more'}|{state: 'missing'}} 'none' for the first
 * config of the history, 'more' while the answer needs older entries, 'missing' for an entry the history no longer has
 */
export function findConfigBefore(entries, entryId, complete) {
    const index = entries.findIndex(entry => entry.id === entryId)
    if (index < 0)
        return {state: complete ? 'missing' : 'more'}
    const before = entries.slice(index + 1).find(entry => appliedStatuses.has(entry.status))
    if (before)
        return {state: 'found', before}
    return {state: complete ? 'none' : 'more'}
}
