/**
 * Copy a value with the keys of every object in sorted order; arrays keep their order.
 * @param {*} source
 * @return {*}
 */
export function sortKeys(source) {
    if (!source || typeof source !== 'object')
        return source

    if (Array.isArray(source))
        return source.map(sortKeys)

    const sortedKeys = Object.keys(source).sort()
    const sortedObj = {}
    for (const key of sortedKeys) {
        sortedObj[key] = sortKeys(source[key])
    }
    return sortedObj
}

/**
 * @param {*} value
 * @param {Number} [indent]
 * @return {String}
 */
export function toSortedJson(value, indent = 0) {
    return JSON.stringify(sortKeys(value), null, indent)
}
