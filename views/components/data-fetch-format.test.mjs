import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readNodeFetchIssues, readClusterFetchIssues, formatDuration, formatGateways, readGatewayLock, gatewayLockTitles, readDataFetchSections, formatTableTime, isDataFetchAnswer} from './data-fetch-format.mjs'

test('fetch issues are read from the open statistics, and an orchestrator that sends none shows none', () => {
    const statistics = {fetchIssues: {
        nodes: {GA: ['exchanges: a fetch takes 45.0 s on this node and 6.0 s on the other nodes', 5]},
        cluster: ['exchanges: the median fetch time of the nodes is 16.0 s']
    }}
    assert.deepEqual(readNodeFetchIssues(statistics, 'GA'), ['Data fetch, exchanges: a fetch takes 45.0 s on this node and 6.0 s on the other nodes'])
    assert.deepEqual(readNodeFetchIssues(statistics, 'GB'), [])
    assert.deepEqual(readClusterFetchIssues(statistics), ['Data fetch, exchanges: the median fetch time of the nodes is 16.0 s'])
    for (const older of [undefined, {}, {fetchIssues: null}, {fetchIssues: {nodes: 'x', cluster: 'x'}}]) {
        assert.deepEqual(readNodeFetchIssues(older, 'GA'), [])
        assert.deepEqual(readClusterFetchIssues(older), [])
    }
})

const dash = '–'

test('a duration is shown in seconds with one decimal, and a missing one as a dash', () => {
    assert.equal(formatDuration(6012), '6.0 s')
    assert.equal(formatDuration(44800), '44.8 s')
    assert.equal(formatDuration(0), '0.0 s')
    assert.equal(formatDuration(null), dash)
    assert.equal(formatDuration(undefined), dash)
})

test('gateway numbers read "1 of 3", "none" when none is configured, and a dash when the node reports none', () => {
    assert.equal(formatGateways({configured: 3, answering: 1}), '1 of 3')
    assert.equal(formatGateways({configured: 3, answering: 3}), '3 of 3')
    assert.equal(formatGateways({configured: 0, answering: 0}), 'none')
    assert.equal(formatGateways(null), dash)
    assert.equal(formatGateways(undefined), dash)
})

test('the table: a gateway column where the orchestrator sends gateway numbers, a dash for a node that reports nothing', () => {
    const res = {timestamp: 1, sections: [
        {source: 'exchanges', baseAsset: 'USD', label: 'exchanges', clusterMedian: 6000, rows: [
            {pubkey: 'GA', last: 6000, median: 6000, slowest: 6100, failed: 0, late: 0, issue: false, gateways: {configured: 3, answering: 3}},
            {pubkey: 'GB', last: 18100, median: 18100, slowest: 18200, failed: 0, late: 0, issue: true, gateways: {configured: 0, answering: 0}},
            {pubkey: 'GC', last: 44800, median: 44800, slowest: 45000, failed: 0, late: 60, issue: true, gateways: {configured: 3, answering: 1}},
            {pubkey: 'GD', last: null, median: null, slowest: null, failed: null, late: null, issue: false, gateways: null}
        ]},
        {source: 'forex', baseAsset: 'USD', label: 'forex', clusterMedian: null, rows: [
            {pubkey: 'GA', last: 900, median: 1000, slowest: 1200, failed: 2, late: 0, issue: false}
        ]},
        {source: 'pubnet', baseAsset: 'XLM', label: 'pubnet (XLM)', rows: 'none'}
    ]}
    assert.deepEqual(readDataFetchSections(res), [
        {
            label: 'exchanges',
            columns: ['gateways', 'last', 'median', 'slowest', 'failed', 'late'],
            rows: [
                {pubkey: 'GA', issue: false, lock: 'open', cells: ['3 of 3', '6.0 s', '6.0 s', '6.1 s', '0', '0']},
                {pubkey: 'GB', issue: true, lock: null, cells: ['none', '18.1 s', '18.1 s', '18.2 s', '0', '0']},
                {pubkey: 'GC', issue: true, lock: 'open', cells: ['1 of 3', '44.8 s', '44.8 s', '45.0 s', '0', '60']},
                {pubkey: 'GD', issue: false, lock: null, cells: [dash, dash, dash, dash, dash, dash]}
            ],
            clusterMedian: '6.0 s'
        },
        {
            label: 'forex',
            columns: ['last', 'median', 'slowest', 'failed', 'late'],
            rows: [{pubkey: 'GA', issue: false, cells: ['0.9 s', '1.0 s', '1.2 s', '2', '0']}],
            clusterMedian: dash
        }
    ])
    //an answer that is a refusal, or no answer, has no sections
    assert.deepEqual(readDataFetchSections({error: 'Unauthorized'}), [])
    assert.deepEqual(readDataFetchSections(undefined), [])
})

test('fetch issues of an odd shape give no lines', () => {
    for (const fetchIssues of [[], 'text', {nodes: [], cluster: 'x'}, {nodes: null, cluster: null}]) {
        assert.deepEqual(readNodeFetchIssues({fetchIssues}, 'GA'), [])
        assert.deepEqual(readClusterFetchIssues({fetchIssues}), [])
    }
    assert.deepEqual(readNodeFetchIssues({fetchIssues: {nodes: {}}}, 'constructor'), [])
    assert.deepEqual(readNodeFetchIssues({fetchIssues: {nodes: {}}}, '__proto__'), [])
    for (const value of ['line', 5, null, {0: 'a'}]) {
        assert.deepEqual(readNodeFetchIssues({fetchIssues: {nodes: {GA: value}}}, 'GA'), [])
    }
})

test('a row without a public key is left out, and a section is named by its label or its source', () => {
    const rows = [{pubkey: 'GA', last: 1000}, {last: 1000}, {pubkey: 5}, {pubkey: null}]
    const sections = readDataFetchSections({sections: [
        {source: 'exchanges', label: 'exchanges', rows},
        {source: 'forex', label: 5, rows: []},
        {source: 'pubnet', rows: []},
        {label: 7, rows: []},
        {rows: []}
    ]})
    assert.deepEqual(sections.map(section => section.label), ['exchanges', 'forex', 'pubnet'])
    assert.deepEqual(sections[0].rows.map(row => row.pubkey), ['GA'])
})

test('a section with only some gateway numbers has the column, and an empty one has no rows', () => {
    const sections = readDataFetchSections({sections: [
        {source: 'exchanges', label: 'exchanges', clusterMedian: 1000, rows: [
            {pubkey: 'GA', last: 1000, median: 1000, slowest: 1000, failed: 0, late: 0, gateways: {configured: 2, answering: 1}},
            {pubkey: 'GB', last: 1000, median: 1000, slowest: 1000, failed: 0, late: 0}
        ]},
        {source: 'forex', label: 'forex', rows: []}
    ]})
    assert.equal(sections[0].columns[0], 'gateways')
    assert.equal(sections[0].rows[0].cells[0], '1 of 2')
    assert.equal(sections[0].rows[1].cells[0], dash)
    assert.deepEqual(sections[1].rows, [])
    assert.equal(sections[1].clusterMedian, dash)
})

test('durations that are not finite numbers are a dash', () => {
    for (const value of [NaN, Infinity, -Infinity, '5000', {}]) {
        assert.equal(formatDuration(value), dash)
    }
    const [section] = readDataFetchSections({sections: [{source: 'x', label: 'x', clusterMedian: NaN, rows: [
        {pubkey: 'GA', last: NaN, median: Infinity, slowest: '5000', failed: NaN, late: Infinity}
    ]}]})
    assert.deepEqual(section.rows[0].cells, [dash, dash, dash, dash, dash])
    assert.equal(section.clusterMedian, dash)
})

test('the time of a table is the UTC time of day, and empty without a usable timestamp', () => {
    assert.equal(formatTableTime(Date.UTC(2026, 11, 5, 9, 4, 7)), '09:04:07 UTC')
    assert.equal(formatTableTime(Date.UTC(2026, 11, 5, 23, 59, 59, 999)), '23:59:59 UTC')
    for (const value of [0, -5, NaN, Infinity, '1700000000000', null, undefined, {}, 8.64e15 + 1]) {
        assert.equal(formatTableTime(value), '')
    }
})

test('only an object without an error is a table answer', () => {
    assert.equal(isDataFetchAnswer({timestamp: 1, sections: []}), true)
    assert.equal(isDataFetchAnswer({}), true)
    for (const value of [null, undefined, 'text', 5, [], {error: 'Unauthorized'}, {error: {code: 1}}]) {
        assert.equal(isDataFetchAnswer(value), false)
    }
})

test('the lock of a node is closed only when it reports the boolean true, open when it reports anything else, and none without gateways', () => {
    assert.equal(readGatewayLock({configured: 3, answering: 3, signedOnly: true}), 'closed')
    assert.equal(readGatewayLock({configured: 3, answering: 3, signedOnly: false}), 'open')
    assert.equal(readGatewayLock({configured: 3, answering: 3}), 'open')
    assert.equal(readGatewayLock({configured: 3, answering: 1, signedOnly: 'true'}), 'open')
    assert.equal(readGatewayLock({configured: 0, answering: 0, signedOnly: true}), null)
    assert.equal(readGatewayLock(null), null)
    assert.equal(readGatewayLock(undefined), null)
    assert.deepEqual(gatewayLockTitles, {
        closed: 'This node sends its gateways only signed and encrypted data',
        open: 'This node may still send a gateway its key and unencrypted data'
    })
})

test('the lock is on the rows of a section with gateways and on no other', () => {
    const sections = readDataFetchSections({sections: [
        {source: 'exchanges', label: 'exchanges', rows: [
            {pubkey: 'GA', gateways: {configured: 2, answering: 2, signedOnly: true}},
            {pubkey: 'GB', gateways: {configured: 2, answering: 2, signedOnly: false}},
            {pubkey: 'GC'}
        ]},
        {source: 'forex', label: 'forex', rows: [{pubkey: 'GA'}]}
    ]})
    assert.deepEqual(sections[0].rows.map(row => row.lock), ['closed', 'open', null])
    assert.equal(Object.hasOwn(sections[1].rows[0], 'lock'), false)
})
