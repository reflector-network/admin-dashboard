/**
 * How a call proves who sends it
 * @readonly
 * @enum {string}
 */
export const AuthBy = {session: 'session', signature: 'signature', none: 'none'}

/**
 * The text of a login that got no answer: the request did not reach the orchestrator or it does not know the route
 * @type {string}
 */
export const loginNoAnswer = 'The orchestrator did not answer the login. It is unreachable or older than this dashboard.'

/**
 * The text of a call that has no authorization to use: the grant ended, or a login finished after it changed
 * @type {string}
 */
export const authorizationChanged = 'The authorization ended or changed.'

/**
 * Tells a refused login from one that got no answer
 * @param {any} error - what the login rejected with
 * @return {Error} the same error when the orchestrator answered it (it has a status other than 404), otherwise one with
 * loginNoAnswer: no answer at all, or a 404, which an orchestrator older than this dashboard gives when no CORS
 * preflight runs (behind a same-origin proxy, for example)
 */
export function describeLoginFailure(error) {
    return error?.status && error.status !== 404 ? error : new Error(loginNoAnswer)
}

/**
 * The session logic: the token, the login in flight and the one repeat after a refusal. The token lives in the closure
 * and nowhere else
 * @param {object} params - the parts the logic works with
 * @param {function(): Promise<{token: string}>} params.login - asks the orchestrator for a session
 * @param {function(string): Promise<any>} params.logout - ends a session on the orchestrator
 * @param {function(): string} params.currentKey - the key Albedo's grant is for, '' without a grant
 * @return {{request: function(function(string): Promise<any>): Promise<any>, open: function(): Promise<void>, sync: function(): void}}
 */
export function createSession({login, logout, currentKey}) {
    let current = null //{token, key}
    let pending = null //the login in flight

    function endOnOrchestrator(token) {
        try {
            Promise.resolve(logout(token)).catch(() => {}) //a failed logout is not shown
        } catch (e) {
            //nor one that throws at once
        }
    }

    async function startLogin() {
        const key = currentKey()
        const answer = await login()
        const token = answer?.token
        if (typeof token !== 'string' || !token)
            throw new Error(loginNoAnswer) //an answer without a token is no session: keep nothing
        if (currentKey() !== key) {
            endOnOrchestrator(token)
            throw new Error(authorizationChanged)
        }
        current = {token, key}
        return token
    }

    function endStale() {
        if (!current || current.key === currentKey())
            return
        const {token} = current
        current = null
        endOnOrchestrator(token)
    }

    function getToken() {
        endStale() //a session is only used for the key it was made for
        if (current)
            return Promise.resolve(current.token)
        if (!currentKey())
            return Promise.reject(new Error(authorizationChanged)) //no grant: no login, so no Albedo popup
        if (!pending) {
            const attempt = startLogin()
            pending = attempt
            const clear = () => {
                if (pending === attempt)
                    pending = null
            }
            attempt.then(clear, clear)
        }
        return pending
    }

    return {
        /**
         * Sends a call with the session's token. A session made for another key is ended first. A 401 drops that
         * session and repeats the call once with a new one. Without a grant it rejects with authorizationChanged
         * and does not log in
         * @param {function(string): Promise<any>} send - sends the call with the token
         * @return {Promise<any>}
         */
        async request(send) {
            const token = await getToken()
            try {
                return await send(token)
            } catch (e) {
                if (e?.status !== 401)
                    throw e
                if (current?.token === token)
                    current = null
            }
            return send(await getToken())
        },
        /**
         * Logs in when there is no session. A session made for another key is ended first. Without a grant it rejects
         * with authorizationChanged and does not log in
         * @return {Promise<void>}
         */
        async open() {
            await getToken()
        },
        /**
         * Ends the session when the grant is gone or is for another key
         */
        sync() {
            endStale()
        }
    }
}

/**
 * Sends a call the way its authorization says
 * @param {object} params - the parts the logic works with
 * @param {string} params.by - an AuthBy value
 * @param {boolean} params.hasGrant - whether Albedo's grant is there
 * @param {{request: function(function(string): Promise<any>): Promise<any>}} params.session - from createSession
 * @param {function(): Promise<string>} params.sign - gives the signed header value
 * @param {function(?string): Promise<any>} params.send - sends the call with the authorization header, or none
 * @return {Promise<any>}
 */
export async function sendAuthorized({by, hasGrant, session, sign, send}) {
    if (by === AuthBy.none || !hasGrant)
        return send(null)
    if (by === AuthBy.signature)
        return send(await sign())
    return session.request(token => send('Bearer ' + token))
}
