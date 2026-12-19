/*eslint-disable require-await */ //the fakes stand for network calls and are async on purpose
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {AuthBy, authorizationChanged, createSession, describeLoginFailure, loginNoAnswer, sendAuthorized} from './session.mjs'

const refusal = (status, message) => Object.assign(new Error(message), {status})

/**
 * A session over a fake orchestrator. Logins give T1, T2, ...; `valid` holds the tokens it still takes
 * @param {function(): Promise<{token: string}>} [login] - replaces the fake login
 * @return {{state: object, session: object, send: function(string): Promise<string>}}
 */
function setup(login) {
    const state = {key: 'GA', logins: 0, logouts: [], valid: new Set(), sends: [], loginError: null, logoutError: null}
    const session = createSession({
        login: login || (async () => {
            state.logins++
            if (state.loginError)
                throw state.loginError
            state.valid.add('T' + state.logins)
            return {token: 'T' + state.logins}
        }),
        logout: async token => {
            state.logouts.push(token)
            state.valid.delete(token)
            if (state.logoutError)
                throw state.logoutError
        },
        currentKey: () => state.key
    })
    const send = async token => {
        state.sends.push(token)
        if (!state.valid.has(token))
            throw refusal(401, 'Unauthorized. Session is not valid')
        return 'answer for ' + token
    }
    return {state, session, send}
}

test('1. the first request logs in and the next ones use that session', async () => {
    const {state, session, send} = setup()
    assert.deepEqual([await session.request(send), await session.request(send)], ['answer for T1', 'answer for T1'])
    assert.equal(state.logins, 1)
})

test('2. requests that start together wait for one login', async () => {
    const {state, session, send} = setup()
    await Promise.all([session.request(send), session.request(send), session.open()])
    assert.deepEqual([state.logins, state.sends], [1, ['T1', 'T1']])
})

test('3. a refused session costs one login and one repeat', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.valid.clear() //the orchestrator restarted
    assert.equal(await session.request(send), 'answer for T2')
    assert.deepEqual([state.logins, state.sends, state.logouts], [2, ['T1', 'T1', 'T2'], []])
})

test('4. a second refusal goes to the caller: one login, one repeat, no loop', async () => {
    const {state, session} = setup()
    const sends = []
    const refuse = async token => {
        sends.push(token)
        throw refusal(401, 'Unauthorized. This route needs a signed request')
    }
    await assert.rejects(session.request(refuse), e => e.status === 401 && e.message === 'Unauthorized. This route needs a signed request')
    assert.deepEqual([state.logins, sends], [2, ['T1', 'T2']])
})

test('5. two requests refused together log in once and both use the new session', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.valid.clear()
    assert.deepEqual(await Promise.all([session.request(send), session.request(send)]), ['answer for T2', 'answer for T2'])
    assert.deepEqual([state.logins, state.logouts], [2, []])
})

test('6. an error that is not a 401 passes through and keeps the session', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    await assert.rejects(session.request(() => Promise.reject(refusal(502, 'Bad gateway.'))), e => e.status === 502)
    await session.request(send)
    assert.equal(state.logins, 1)
})

test('7. a refused login reaches the caller unchanged and nothing is sent', async () => {
    const {state, session, send} = setup()
    state.loginError = refusal(401, 'Unauthorized. Pubkey is not registered')
    await assert.rejects(session.request(send), e => e === state.loginError)
    await assert.rejects(session.open(), e => e === state.loginError)
    assert.deepEqual([state.logins, state.sends], [2, []])
})

test('8. when the grant ends the session is ended on the orchestrator and forgotten', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.key = ''
    session.sync()
    session.sync()
    assert.deepEqual(state.logouts, ['T1'])
    state.key = 'GA'
    assert.equal(await session.request(send), 'answer for T2')
})

test('9. a change that keeps the key ends nothing, and sync without a session does nothing', async () => {
    const {state, session, send} = setup()
    session.sync()
    await session.request(send)
    session.sync()
    assert.deepEqual([state.logouts, state.logins], [[], 1])
})

test('10. another key ends the session', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.key = 'GB'
    session.sync()
    assert.deepEqual(state.logouts, ['T1'])
})

test('11. a failed logout is not shown', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.logoutError = new TypeError('Failed to fetch')
    state.key = ''
    assert.doesNotThrow(() => session.sync())
    await new Promise(resolve => setImmediate(resolve)) //an unhandled rejection would fail the run here
})

test('12. a grant that ends while the login runs: the late session is ended and not kept', async () => {
    let answer
    const late = new Promise(resolve => {
        answer = resolve
    })
    const {state, session, send} = setup(() => late)
    const waiting = session.request(send)
    await new Promise(resolve => setImmediate(resolve)) //the login is on its way
    state.key = ''
    answer({token: 'LATE'})
    await assert.rejects(waiting, e => e.message === authorizationChanged)
    assert.deepEqual([state.logouts, state.sends], [['LATE'], []])
})

test('13. open with a session does nothing', async () => {
    const {state, session} = setup()
    await session.open()
    await session.open()
    assert.equal(state.logins, 1)
})

test('14. a login that got no answer is described; a refusal keeps its own text', () => {
    assert.equal(loginNoAnswer, 'The orchestrator did not answer the login. It is unreachable or older than this dashboard.')
    assert.equal(describeLoginFailure(new TypeError('Failed to fetch')).message, loginNoAnswer)
    const refused = refusal(401, 'Unauthorized. Pubkey is not registered')
    assert.equal(describeLoginFailure(refused), refused)
    assert.equal(describeLoginFailure(refusal(404, 'Not found')).message, loginNoAnswer) //an orchestrator without POST /session
})

test('15. a call is sent the way it says', async () => {
    const {session} = setup()
    const sign = async () => 'GA.signature.1'
    const send = async header => header
    assert.equal(await sendAuthorized({by: AuthBy.none, hasGrant: true, session, sign, send}), null)
    assert.equal(await sendAuthorized({by: AuthBy.signature, hasGrant: true, session, sign, send}), 'GA.signature.1')
    assert.equal(await sendAuthorized({by: AuthBy.session, hasGrant: true, session, sign, send}), 'Bearer T1')
})

test('16. without the grant nothing is signed, no login is tried and no header is sent', async () => {
    const {state, session} = setup()
    const sign = () => assert.fail('signed without a grant')
    for (const by of [AuthBy.session, AuthBy.signature, AuthBy.none])
        assert.equal(await sendAuthorized({by, hasGrant: false, session, sign, send: async header => header}), null)
    assert.equal(state.logins, 0)
})

test('17. a call refused after the grant ended does not log in again', async () => {
    const {state, session} = setup()
    let refuse
    const sent = new Promise((resolve, reject) => {
        refuse = reject
    })
    const waiting = session.request(() => sent)
    await new Promise(resolve => setImmediate(resolve)) //the login is done and the call is on its way with T1
    state.key = ''
    session.sync()
    refuse(refusal(401, 'Unauthorized. Session is not valid'))
    await assert.rejects(waiting, e => e.message === authorizationChanged)
    assert.deepEqual([state.logins, state.logouts], [1, ['T1']])
})

test('18. without a grant neither open nor request logs in', async () => {
    const {state, session, send} = setup()
    state.key = ''
    await assert.rejects(session.open(), e => e.message === authorizationChanged)
    await assert.rejects(session.request(send), e => e.message === authorizationChanged)
    assert.deepEqual([state.logins, state.sends], [0, []])
    assert.equal(authorizationChanged, 'The authorization ended or changed.')
})

test('19. a call made after the key changed never uses the old key\'s session, even before sync ran', async () => {
    const {state, session, send} = setup()
    await session.request(send)
    state.key = 'GB'
    assert.equal(await session.request(send), 'answer for T2')
    assert.deepEqual([state.logouts, state.sends], [['T1'], ['T1', 'T2']])
})

test('20. a login answer without a token is not kept and nothing is sent', async () => {
    const {state, session, send} = setup(() => Promise.resolve({}))
    await assert.rejects(session.request(send), e => e.message === loginNoAnswer)
    await assert.rejects(session.open(), e => e.message === loginNoAnswer)
    assert.deepEqual([state.sends, state.logouts], [[], []])
})
