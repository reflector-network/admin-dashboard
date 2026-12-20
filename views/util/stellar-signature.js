import {Keypair} from '@stellar/stellar-sdk'

/**
 * Checks an Ed25519 signature of a payload hash, as the nodes and the orchestrator check a config signature
 * @param {string} pubkey - the signer's public key
 * @param {string} payloadHashHex - the payload hash, hex
 * @param {string} signatureHex - the signature, hex
 * @return {boolean} false for a signature that does not verify, and for any value that cannot be read
 */
export function verifyStellarSignature(pubkey, payloadHashHex, signatureHex) {
    try {
        return Keypair.fromPublicKey(pubkey).verify(Buffer.from(payloadHashHex, 'hex'), Buffer.from(signatureHex, 'hex'))
    } catch (e) {
        return false
    }
}
