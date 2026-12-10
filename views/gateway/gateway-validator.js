import {postApi} from '../../api/interface'
import {createGatewayValidation} from './gateway-validation.mjs'

/**
 * Validates the gateways through the orchestrator; a gateway seen as healthy is not validated again in this session
 * @param {string[]} gateways
 * @param {string} validationKey
 * @return {Promise<Object<string, string>>} the text to show for each gateway
 */
export const validateGateways = createGatewayValidation(
    (urls, validationKey) => postApi('validate-gateways', {urls, validationKey})
)
