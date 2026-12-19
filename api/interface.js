import {signData} from '../providers/albedo-provider'
import clientStatus from '../state/client-status'
import sortObjectKeys from './../views/util/object-key-sorter'
import {shortenString} from '@stellar-expert/formatter'
import {buildRouteBinding} from './route-binding.mjs'
import {readApiResponse} from './api-response.mjs'
import {gatewaysBody} from '../views/gateway/gateway-state.mjs'
import {AuthBy, createSession, describeLoginFailure, sendAuthorized} from './session.mjs'

const nodesMapping = new Map()

export function getNodePublicKeys() {
    return getApi('nodes', {}, AuthBy.none)
}

export function getCurrentConfig() {
    return getApi('config')
        .then(res => {
            const {nodes} = res.currentConfig.config.config
            for (const [key, props] of Object.entries(nodes)) {
                nodesMapping.set(key, props)
            }
            return res
        })
}

export function getConfigHistory(params) {
    return getApi('config/history', params)
}

export function getServerLogs(node) {
    return getApi('logs', withNodeParam(node), AuthBy.signature)
}

export function getLogFile(filename, node) {
    return getApi('logs/' + filename, withNodeParam(node), AuthBy.signature)
}

export function getStatistics() {
    return getApi('statistics', {}, AuthBy.none)
}

export function getDataFetch() {
    return getApi('statistics/data-fetch')
}

export function getNotificationSettings() {
    return getApi('settings/node')
}

export function getGatewaysInfo() {
    return getApi('gateways', {}, AuthBy.signature)
}

export function updateGatewaysInfo({challenge, urls, signedOnly}) {
    return postApi('gateways', gatewaysBody({challenge, urls, signedOnly}), AuthBy.signature)
}

export function getMetrics() {
    return getApi('metrics', {})
}

export async function getTx(hash) {
    const res = await fetch('https://horizon.stellar.org/transactions/' + hash, {
        method: 'GET'
    })
    return res.json()
}

/**
 * Return org domain for a given node pubkey
 * @param {string} key
 * @return {string}
 */
export function resolveNodeName(key) {
    return nodesMapping.get(key)?.domain || shortenString(key, 12)
}

/**
 * Return current cluster nodes list
 * @return {string[]}
 */
export function getNodeKeys() {
    return Array.from(nodesMapping.keys())
}

export async function postApi(action, data, by = AuthBy.session) {
    return await sendAuthorized({
        by,
        hasGrant: clientStatus.hasSession,
        session: apiSession,
        sign: () => {
            const nonce = generateNonce()
            //the signature covers the route and its query as well; without it every POST is refused
            const payload = sortObjectKeys({...data, nonce, path: buildRouteBinding(action, nonce)})
            return generateAuthHeader(payload, nonce)
        },
        send: authorizationHeader => fetchApi(action, {
            method: 'POST',
            authorizationHeader,
            body: JSON.stringify(data)
        })
    })
}

async function getApi(endpoint, data = {}, by = AuthBy.session) {
    const getRelativeUrl = (params) => endpoint + (params.size > 0 ? '?' + params.toString() : '')
    const relativeUrl = getRelativeUrl(new URLSearchParams(data))
    return await sendAuthorized({
        by,
        hasGrant: clientStatus.hasSession,
        session: apiSession,
        sign: () => {
            const nonce = generateNonce()
            const payloadData = getRelativeUrl(new URLSearchParams(sortObjectKeys({...data, nonce})))
            return generateAuthHeader(payloadData, nonce)
        },
        send: authorizationHeader => fetchApi(relativeUrl, {authorizationHeader})
    })
}

/**
 * Signs a POST to the session route with an empty body, the way postApi signs one, and sends it
 * @return {Promise<{token: string}>}
 */
async function loginToOrchestrator() {
    const nonce = generateNonce()
    const payload = sortObjectKeys({nonce, path: buildRouteBinding('session', nonce)})
    const authorizationHeader = await generateAuthHeader(payload, nonce)
    try {
        return await fetchApi('session', {method: 'POST', authorizationHeader, body: JSON.stringify({})})
    } catch (e) {
        throw describeLoginFailure(e)
    }
}

const apiSession = createSession({
    login: loginToOrchestrator,
    logout: token => fetchApi('session', {method: 'DELETE', authorizationHeader: 'Bearer ' + token}),
    currentKey: () => clientStatus.hasSession ? clientStatus.clientPublicKey : ''
})
//Albedo's grant ending, the "change" link and a new key all reach clientStatus, and clientStatus tells its listeners
clientStatus.subscribe(() => apiSession.sync())

/**
 * Logs in to the orchestrator when there is no session yet
 * @return {Promise<void>}
 */
export function openApiSession() {
    return apiSession.open()
}

/**
 * @param {{}} payload - payload to sign with nonce
 * @param {number} nonce - nonce to include in header
 * @returns {Promise<string>}
 */
async function generateAuthHeader(payload, nonce) {
    const signature = await signData(payload)
    return `${clientStatus.clientPublicKey}.${signature}.${nonce}`
}

async function fetchApi(relativeUrl, {method = 'GET', authorizationHeader = null, body = undefined}) {
    const url = orchestratorApiOrigin + relativeUrl
    const headers = {'Content-Type': 'application/json'}
    if (authorizationHeader) {
        headers.Authorization = authorizationHeader
    }
    const res = await fetch(url, {
        method,
        headers,
        body
    })
    return await readApiResponse(res)
}

function generateNonce() {
    return new Date().getTime()
}

function withNodeParam(node) {
    const params = {}
    if (node) {
        params.node = node
    }
    return params
}
