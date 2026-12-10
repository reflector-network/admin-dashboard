/**
 * Builds the gateway validation used by the gateway list. A gateway that validated as healthy is remembered for the
 * rest of the session, by key and url, and is not probed again: every probe hands the validation key to the
 * orchestrator, so one that is not needed is not made. Any other status is checked again on the next view
 * @param {function(string[], string): Promise<Object<string, {status: string, error: string}>>} post - sends the urls
 * and the key to the orchestrator's validate-gateways route
 * @return {function(string[], string): Promise<Object<string, string>>} validates a list; the result maps each url to
 * the text shown next to it
 */
export function createGatewayValidation(post) {
    const healthy = new Set()
    const cacheKey = (gateway, validationKey) => `${validationKey}\n${gateway}`

    return async function validateGateways(gateways, validationKey) {
        const res = {}
        const gatewaysToValidate = []
        for (const gateway of gateways) {
            if (healthy.has(cacheKey(gateway, validationKey))) {
                res[gateway] = 'healthy'
            } else {
                gatewaysToValidate.push(gateway)
            }
        }
        if (!gatewaysToValidate.length)
            return res
        try {
            const validationResult = await post(gatewaysToValidate, validationKey)
            for (const [gateway, result] of Object.entries(validationResult)) {
                let status = result.status
                if (result.error) {
                    status += ` (${result.error})`
                }
                res[gateway] = status
                if (status === 'healthy') {
                    healthy.add(cacheKey(gateway, validationKey))
                }
            }
        } catch (e) {
            console.error(e)
            //the orchestrator's reason, for example a url the gateway rules refuse, instead of a bare failure
            for (const gateway of gatewaysToValidate) {
                res[gateway] = `unknown (${e?.message || 'validation request failed'})`
            }
        }
        return res
    }
}
