import {postApi} from '../../api/interface'
import {checkSwitchList, createGatewayValidation, decideGatewayToAdd as decide} from './gateway-validation.mjs'

const post = (urls, {validationKey, signingKey}, adding = false) =>
    postApi('validate-gateways', adding ? {urls, validationKey, signingKey, adding} : {urls, validationKey, signingKey})

//the validation of gateways through the orchestrator, with the memory of the gateways seen as healthy
const validation = createGatewayValidation(post)

/**
 * Validates the gateways through the orchestrator; a gateway seen as healthy is not validated again in this session
 * @param {string[]} gateways
 * @param {{validationKey: string, signingKey: string}} keys
 * @return {Promise<Object<string, string>>} the text to show for each gateway
 */
export const validateGateways = validation.validateGateways

/**
 * Like validateGateways, with the kind of each gateway as well; {fresh: true} asks about every gateway again
 * @param {string[]} gateways
 * @param {{validationKey: string, signingKey: string}} keys
 * @param {{fresh: boolean}} [options]
 * @return {Promise<{statuses: Object<string, string>, kinds: Object<string, 'new'|'old'|null>, failed: boolean}>} failed: the
 * request to the orchestrator failed; the statuses then say unknown, with the reason
 */
export const checkGateways = validation.checkGateways

/**
 * Has the orchestrator check a gateway before it is added: only one that runs 1.2.0 or later and takes requests signed
 * with key 2 passes, and only for a node of the lowest node version or later. In the first setup a node the
 * orchestrator does not know yet may add a gateway without the check
 * @param {string} gateway - url of the gateway
 * @param {{validationKey: string, signingKey: string}} keys - the node's gateway keys
 * @param {boolean} [firstSetup] - the gateway is added in the first setup
 * @return {Promise<{refusal: string}|{question: string}>} the reason the gateway is not added, or the question the
 * operator confirms to add it
 */
export const decideGatewayToAdd = (gateway, keys, firstSetup) => decide(post, gateway, keys, firstSetup)

/**
 * Checks the addresses a key change switches to with the keys of the next challenge, in one request in the adding mode
 * (signed requests only, never key 1), without the memory of healthy gateways
 * @param {string[]} gateways - the addresses to check
 * @param {{validationKey: string, signingKey: string}} keys - the keys of the next challenge
 * @return {Promise<{statuses: Object<string, string>, kinds: Object<string, 'new'|'old'|null>, failed: boolean}>}
 */
export const checkGatewaysForSwitch = (gateways, keys) => checkSwitchList(post, gateways, keys)
