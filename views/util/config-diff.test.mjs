import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildDiffRows, configToDiffText, hasConfigChanges, hasHiddenLines, visibleDiffRows} from './config-diff.mjs'

const keyA = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
const keyB = 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB'
const keyC = 'GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC'

function fixture() {
    return {
        minDate: 0,
        clusterSecret: 'SECRET-VALUE-ONE',
        systemAccount: 'GSYSTEM',
        nodes: {
            [keyA]: {pubkey: keyA, domain: 'a.example', url: 'wss://a.example:30347'},
            [keyB]: {pubkey: keyB, domain: 'b.example', url: 'wss://b.example:30347'},
            [keyC]: {pubkey: keyC, domain: 'c.example', url: 'wss://c.example:30347'}
        },
        contracts: {
            CORACLE: {
                type: 'oracle',
                timeframe: 300000,
                feeConfig: {token: 'CTOKEN1', fee: 100},
                assets: [{type: 1, code: 'XLM', threshold: 5}, {type: 2, code: 'BTC', threshold: 10}]
            },
            CDAO: {
                type: 'dao',
                depositParams: {XRF: 1000, USDC: 5}
            }
        }
    }
}

async function rowsFor(mutate) {
    const current = fixture()
    const next = fixture()
    mutate(next)
    return buildDiffRows(await configToDiffText(current), await configToDiffText(next))
}

const lines = rows => rows.filter(r => r.kind === 'line')
const removed = rows => lines(rows).filter(r => r.sign === '-')
const added = rows => lines(rows).filter(r => r.sign === '+')

function assertPair(rows, oldPart, newPart) {
    assert.ok(removed(rows).some(r => r.text.includes(oldPart)), `no removed row with ${oldPart}`)
    assert.ok(added(rows).some(r => r.text.includes(newPart)), `no added row with ${newPart}`)
}

test('a change of two node urls shows as removed and added rows', async () => {
    const rows = await rowsFor(c => {
        c.nodes[keyA].url = 'wss://b.example:30347'
        c.nodes[keyB].url = 'wss://a.example:30347'
    })
    assert.equal(removed(rows).length, 2)
    assert.equal(added(rows).length, 2)
    assertPair(rows, 'wss://a.example:30347', 'wss://b.example:30347')
})

test('a change of three node urls shows each pair under its own pubkey', async () => {
    const rows = await rowsFor(c => {
        c.nodes[keyA].url = 'wss://b.example:30347'
        c.nodes[keyB].url = 'wss://c.example:30347'
        c.nodes[keyC].url = 'wss://a.example:30347'
    })
    const all = lines(rows)
    const expectations = [
        [keyA, 'wss://a.example:30347', 'wss://b.example:30347'],
        [keyB, 'wss://b.example:30347', 'wss://c.example:30347'],
        [keyC, 'wss://c.example:30347', 'wss://a.example:30347']
    ]
    for (const [key, oldUrl, newUrl] of expectations) {
        const idx = all.findIndex(r => r.sign === '-' && r.text.includes(oldUrl) && all.slice(0, all.indexOf(r)).reverse().find(p => p.text.includes('"pubkey"'))?.text.includes(key))
        assert.notEqual(idx, -1, `no removed row of ${key}`)
        assert.ok(all[idx + 1].sign === '+' && all[idx + 1].text.includes(newUrl))
    }
})

test('a node domain change shows as removed and added rows', async () => {
    assertPair(await rowsFor(c => {
        c.nodes[keyA].domain = 'new.example'
    }), 'a.example"', 'new.example')
})

test('an oracle feeConfig token and fee show as removed and added rows', async () => {
    const rows = await rowsFor(c => {
        c.contracts.CORACLE.feeConfig = {token: 'CTOKEN2', fee: 250}
    })
    assertPair(rows, 'CTOKEN1', 'CTOKEN2')
    assertPair(rows, '"fee": 100', '"fee": 250')
})

test('a DAO depositParams entry shows as removed and added rows', async () => {
    assertPair(await rowsFor(c => {
        c.contracts.CDAO.depositParams.USDC = 7
    }), '"USDC": 5', '"USDC": 7')
})

test('an existing asset threshold and type show as removed and added rows', async () => {
    const rows = await rowsFor(c => {
        c.contracts.CORACLE.assets[0].threshold = 6
        c.contracts.CORACLE.assets[0].type = 2
    })
    assertPair(rows, '"threshold": 5', '"threshold": 6')
    assertPair(rows, '"type": 1', '"type": 2')
})

test('the threshold of an added asset shows as an added row', async () => {
    const rows = await rowsFor(c => {
        c.contracts.CORACLE.assets.push({type: 2, code: 'ETH', threshold: 77})
    })
    assert.ok(added(rows).some(r => r.text.includes('"threshold": 77')))
    assert.equal(removed(rows).filter(r => r.text.includes('threshold')).length, 0)
})

test('minDate shows as removed and added rows', async () => {
    assertPair(await rowsFor(c => {
        c.minDate = 1700000000000
    }), '"minDate": 0', '"minDate": 1700000000000')
})

test('a top-level field shows as removed and added rows', async () => {
    assertPair(await rowsFor(c => {
        c.systemAccount = 'GOTHER'
    }), 'GSYSTEM', 'GOTHER')
})

test('a field the code has never seen shows as an added row', async () => {
    const rows = await rowsFor(c => {
        c.futureField = 'surprise'
    })
    assert.ok(added(rows).some(r => r.text.includes('"futureField": "surprise"')))
})

test('clusterSecret shows as fingerprints and never as the value', async () => {
    const rows = await rowsFor(c => {
        c.clusterSecret = 'SECRET-VALUE-TWO'
    })
    const minus = removed(rows).find(r => r.text.includes('clusterSecret'))
    const plus = added(rows).find(r => r.text.includes('clusterSecret'))
    assert.match(minus.text, /fingerprint:[0-9a-f]{8}"/)
    assert.match(plus.text, /fingerprint:[0-9a-f]{8}"/)
    assert.notEqual(minus.text, plus.text)
    assert.ok(!JSON.stringify(rows).includes('SECRET-VALUE'))
})

test('the fingerprint is the first 8 hex characters of the SHA-256 of the value', async () => {
    const text = await configToDiffText({clusterSecret: 'abc'})
    assert.ok(text.includes('fingerprint:ba7816bf"'))
})

test('a null config gives an empty text', async () => {
    assert.equal(await configToDiffText(null), '')
    assert.equal(await configToDiffText(undefined), '')
})

test('equal configs give no rows', async () => {
    assert.deepEqual(await rowsFor(() => {}), [])
})

test('a change in the middle of 40 equal lines keeps 3 lines on each side and folds the rest', async () => {
    const make = mid => ({list: Array.from({length: 40}, (_, i) => (i === 20 ? mid : 'v' + i))})
    const rows = buildDiffRows(await configToDiffText(make('same')), await configToDiffText(make('changed')))
    const folds = rows.filter(r => r.kind === 'fold')
    assert.equal(folds.length, 2)
    const before = rows.slice(0, rows.findIndex(r => r.sign === '-'))
    const after = rows.slice(rows.findLastIndex(r => r.sign === '+') + 1)
    assert.equal(before.filter(r => r.kind === 'line').length, 3)
    assert.equal(after.filter(r => r.kind === 'line').length, 3)
    const total = lines(rows).filter(r => r.sign === ' ').length + folds.reduce((s, f) => s + f.count, 0)
    const textLines = (await configToDiffText(make('same'))).split('\n').length
    assert.equal(total, textLines - 1)
    for (const fold of folds)
        assert.equal(fold.lines.length, fold.count)
})

test('hasConfigChanges is false for a copy and true for any change', () => {
    const x = fixture()
    assert.equal(hasConfigChanges(x, structuredClone(x)), false)
    const y = structuredClone(x)
    y.nodes[keyA].url = 'wss://other.example'
    assert.equal(hasConfigChanges(y, x), true)
    const z = structuredClone(x)
    z.futureField = 1
    assert.equal(hasConfigChanges(z, x), true)
})

test('a value with HTML comes through as plain text', async () => {
    const rows = await rowsFor(c => {
        c.systemAccount = '<script>alert(1)</script>'
    })
    assert.ok(added(rows).some(r => r.text.includes('<script>alert(1)</script>')))
})

test('hidden unchanged lines leave no row; showing all gives every line in order', async () => {
    const before = await configToDiffText({a: Array.from({length: 40}, (_, i) => i)})
    const after = await configToDiffText({a: Array.from({length: 40}, (_, i) => (i === 20 ? 'x' : i))})
    const rows = buildDiffRows(before, after)
    const hidden = visibleDiffRows(rows, false)
    assert.ok(hidden.every(row => row.kind === 'line'))
    assert.equal(hidden.length, rows.filter(row => row.kind === 'line').length)
    const all = visibleDiffRows(rows, true)
    assert.ok(all.every(row => row.kind === 'line'))
    assert.equal(all.length, hidden.length + rows.filter(r => r.kind === 'fold').reduce((s, f) => s + f.count, 0))
    const newNumbers = all.map(row => row.newNo).filter(n => n !== null)
    assert.deepEqual(newNumbers, [...newNumbers].sort((a, b) => a - b))
})

test('a diff with nothing to hide has no hidden lines', async () => {
    assert.equal(hasHiddenLines([]), false)
    const rows = buildDiffRows(await configToDiffText({a: 1}), await configToDiffText({a: 2}))
    assert.equal(hasHiddenLines(rows), false)
    assert.deepEqual(visibleDiffRows(rows, false), rows)
})

test('a diff with folded lines has hidden lines', async () => {
    const before = await configToDiffText({a: Array.from({length: 40}, (_, i) => i)})
    const after = await configToDiffText({a: Array.from({length: 40}, (_, i) => (i === 20 ? 'x' : i))})
    assert.equal(hasHiddenLines(buildDiffRows(before, after)), true)
})
