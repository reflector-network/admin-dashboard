import {minNodeVersion} from './node-version.mjs'

//a UUID as the node writes it
const uuidForm = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
//the base64 of 32 bytes as this page writes it
const base64Form = /^[A-Za-z0-9+/]{43}=$/

//the storage entry of the challenge of the first setup
const setupChallengeKey = 'tmp_challenge'

export const challengeTexts = {
    refused: 'The gateway challenge of this node is not one that the node or the admin dashboard makes, so this page signs nothing made from it and cannot check the gateways.',
    keyChangeAdvice: 'Change the gateway key to move the node to a new challenge.',
    newChallengeAdvice: 'The list is empty: make a new challenge to move the node to one this page can use.',
    newChallengeLink: 'Make a new challenge',
    newChallengeSaved: 'The node uses a new gateway challenge.',
    confirmNewChallenge: 'Save the empty gateway list with a new challenge?',
    updateNodeFirst: `Update the node to ${minNodeVersion} or later first, then change the gateway key here.`,
    uploadRefused: 'The challenge in this file is not one that the node or the admin dashboard makes, so the page does not use it. Build the list here instead: this page makes its own challenge.',
    notText: 'The node answered with a gateway challenge that is not text.'
}

/**
 * Whether the wallet may be asked to sign a text made from this challenge: only the two forms the system makes are
 * signed, a UUID as the node writes it, or the base64 of 32 bytes as this page writes it
 * @param {*} value - the challenge
 * @return {boolean}
 */
export function isSignableChallenge(value) {
    if (typeof value !== 'string')
        return false
    if (uuidForm.test(value))
        return true
    return base64Form.test(value) && Buffer.from(value, 'base64').toString('base64') === value
}

/**
 * @param {function(number): Uint8Array} [randomBytes] - random bytes of the given length
 * @return {string} 32 random bytes in base64
 */
export function makeChallenge(randomBytes = size => globalThis.crypto.getRandomValues(new Uint8Array(size))) {
    return Buffer.from(randomBytes(32)).toString('base64')
}

/**
 * The challenge of the first setup: the stored one while it is in a form the page signs, otherwise a new one, stored
 * @param {Storage} storage - localStorage
 * @param {function(number): Uint8Array} [randomBytes] - random bytes of the given length
 * @return {string}
 */
export function readSetupChallenge(storage, randomBytes) {
    const stored = storage.getItem(setupChallengeKey)
    if (isSignableChallenge(stored))
        return stored
    const challenge = makeChallenge(randomBytes)
    storage.setItem(setupChallengeKey, challenge)
    return challenge
}

/**
 * Reads the text of an uploaded gateways.json
 * @param {string} text - the file
 * @return {{gateways: string[], challenge: string, warning: (string|null)}|{refusal: string}}
 */
export function readUploadedGateways(text) {
    let file
    try {
        file = JSON.parse(text)
    } catch (e) {
        return {refusal: 'Invalid file format'}
    }
    if (typeof file !== 'object' || file === null || Array.isArray(file))
        return {refusal: 'Invalid file format'}
    const {urls, challenge} = file
    if (typeof challenge !== 'string' || !challenge.length)
        return {refusal: 'Invalid challenge'}
    if (!isSignableChallenge(challenge))
        return {refusal: challengeTexts.uploadRefused}
    const gateways = Array.isArray(urls) ? urls : []
    return {gateways, challenge, warning: gateways.length ? null : 'The file doesn\'t contain gateway URLs'}
}
