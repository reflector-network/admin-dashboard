/**
 * A node sends a log file whole when it fits the size it sends at once, and only its newest lines otherwise; its answer
 * then carries `truncated: true`
 * @param {string} fileName - the log file that was asked for
 * @param {{truncated: boolean}} [answer] - the node's answer
 * @returns {string|null} what to tell the operator when the download is not the whole file
 */
export function getCutNotice(fileName, answer) {
    if (answer?.truncated !== true)
        return null
    return `${fileName} is larger than a node sends at once. The download holds only its newest lines.`
}
