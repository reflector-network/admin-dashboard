import {postApi} from '../../api/interface'
import {createGatewayValidation, decideGatewayToAdd as decide} from './gateway-validation.mjs'

const post = (urls, {validationKey, signingKey}, adding = false) =>
    postApi('validate-gateways', adding ? {urls, validationKey, signingKey, adding} : {urls, validationKey, signingKey})

/**
 * Validates the gateways through the orchestrator; a gateway seen as healthy is not validated again in this session
 * @param {string[]} gateways
 * @param {{validationKey: string, signingKey: string}} keys
 * @return {Promise<Object<string, string>>} the text to show for each gateway
 */
export const validateGateways = createGatewayValidation(post)

/**
 * Has the orchestrator check a gateway before it is added: only one that runs 1.1.0 or later and takes requests signed
 * with key 2 passes, and only for a node of the lowest node version or later. In the first setup a node the
 * orchestrator does not know yet may add a gateway without the check
 * @param {string} gateway - url of the gateway
 * @param {{validationKey: string, signingKey: string}} keys - the node's gateway keys
 * @param {boolean} [firstSetup] - the gateway is added in the first setup
 * @return {Promise<{refusal: string}|{question: string}>} the reason the gateway is not added, or the question the
 * operator confirms to add it
 */
export const decideGatewayToAdd = (gateway, keys, firstSetup) => decide(post, gateway, keys, firstSetup)
