//The text put in front of the gateway challenge to get key 2. The node derives its key 2 with the same label, so the
//two have to stay equal
export const signingLabel = 'gateway-signing:'

/**
 * Derives the node's two gateway keys from its gateway challenge, with the wallet that holds the node's key. Key 1, the
 * validation key, is the signature of the challenge: an old gateway (1.0.7) takes it in a header. Key 2, the signing
 * key, is the signature of the challenge behind the signing label: a new gateway (1.2.0 or later; a gateway takes signed requests from 1.1.0 on) takes only requests
 * signed with it, and it is never sent to a gateway
 * @param {string} challenge - the node's gateway challenge
 * @param {function(string): Promise<string>} signData - signs a text with the wallet; answers the signature in hex
 * @return {Promise<{validationKey: string, signingKey: string}>} both keys in base64; rejects when the wallet refuses
 * either signature
 */
export async function deriveGatewayKeys(challenge, signData) {
    const validationKey = toBase64(await signData(challenge))
    const signingKey = toBase64(await signData(signingLabel + challenge))
    return {validationKey, signingKey}
}

/**
 * @param {string} signature - hex
 * @return {string}
 */
function toBase64(signature) {
    return Buffer.from(signature, 'hex').toString('base64')
}
