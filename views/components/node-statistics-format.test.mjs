import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readNodeStatistics, readContractType, formatStatValue, typeTitle} from './node-statistics-format.mjs'

const allNodes = ['GA', 'GB', 'GC']
const honest = {
    version: '0.14.0',
    startTime: 1700000000000,
    totalProcessed: 12,
    submittedTransactions: 3,
    connectedNodes: ['GB'],
    contractStatistics: {
        C1: {contractId: 'C1', type: 'oracle', isInitialized: true, lastOracleTimestamp: 5, totalProcessed: 7},
        S1: {contractId: 'S1', type: 'subscriptions', isInitialized: false, syncDataHash: 'abc', lastSubscriptionId: 4, totalProcessed: 0}
    },
    connectionIssues: ['peer down'],
    timeshift: 12
}

test('an honest record is read as it is, and the nodes it does not reach are listed', () => {
    const shape = readNodeStatistics(honest, allNodes, 'GA')
    assert.deepEqual(shape.connectedNodes, ['GB'])
    assert.deepEqual(shape.disconnectedNodes, ['GC'])
    assert.deepEqual(shape.connectionIssues, ['peer down'])
    assert.equal(shape.timeshift, 12)
    assert.equal(shape.version, '0.14.0')
    assert.deepEqual(shape.contracts[0], {contractId: 'C1', type: 'oracle', isInitialized: true, lastOracleTimestamp: 5, totalProcessed: 7, syncDataHash: null, lastSubscriptionId: null})
    assert.deepEqual(shape.contracts[1], {contractId: 'S1', type: 'subscriptions', isInitialized: false, lastOracleTimestamp: null, totalProcessed: 0, syncDataHash: 'abc', lastSubscriptionId: 4})
    assert.deepEqual(readNodeStatistics({...honest, connectedNodes: ['GB', 'GC']}, allNodes, 'GA').disconnectedNodes, [])
})

test('a record without connectedNodes gives null lists', () => {
    for (const connectedNodes of [undefined, 5, 'GB', null, {}]) {
        const shape = readNodeStatistics({...honest, connectedNodes}, allNodes, 'GA')
        assert.equal(shape.connectedNodes, null)
        assert.equal(shape.disconnectedNodes, null)
    }
})

test('broken inputs give the safe shape', () => {
    for (const stat of [null, undefined, 'x', 5, [], {}]) {
        const shape = readNodeStatistics(stat, allNodes, 'GA')
        assert.equal(shape.connectedNodes, null)
        assert.equal(shape.disconnectedNodes, null)
        assert.deepEqual(shape.contracts, [])
        assert.deepEqual(shape.connectionIssues, [])
        assert.equal(shape.timeshift, 0)
        assert.equal(shape.version, null)
        assert.equal(shape.totalProcessed, null)
    }
    const shape = readNodeStatistics({
        connectedNodes: ['GB', 7, null, {}],
        connectionIssues: 'down',
        timeshift: 'late',
        version: {x: 1},
        totalProcessed: '5',
        contractStatistics: {C1: {type: 5, isInitialized: 'yes', lastOracleTimestamp: Infinity, totalProcessed: {}, syncDataHash: 9}}
    }, allNodes, 'GA')
    assert.deepEqual(shape.connectedNodes, ['GB'])
    assert.deepEqual(shape.connectionIssues, [])
    assert.equal(shape.timeshift, 0)
    assert.equal(shape.version, null)
    assert.equal(shape.totalProcessed, null)
    assert.deepEqual(shape.contracts, [{contractId: 'C1', type: null, isInitialized: null, lastOracleTimestamp: null, totalProcessed: null, syncDataHash: null, lastSubscriptionId: null}])
    assert.deepEqual(readNodeStatistics({connectionIssues: ['a', 5, 'b']}, allNodes, 'GA').connectionIssues, ['a', 'b'])
    assert.deepEqual(readNodeStatistics(honest, null, 'GA').disconnectedNodes, [])
})

test('contractStatistics {x: null} gives no contract', () => {
    assert.deepEqual(readNodeStatistics({contractStatistics: {x: null, y: 5, z: []}}, allNodes, 'GA').contracts, [])
})

test('oracleStatistics only gives its contracts', () => {
    const shape = readNodeStatistics({oracleStatistics: {C1: {oracleId: 'C1', type: 'oracle', lastOracleTimestamp: 9}}}, allNodes, 'GA')
    assert.equal(shape.contracts.length, 1)
    assert.equal(shape.contracts[0].contractId, 'C1')
    assert.equal(shape.contracts[0].lastOracleTimestamp, 9)
})

test('an honest record is read in full when broken records are read around it', () => {
    const shapes = [honest, {contractStatistics: {x: null}}, null].map(stat => readNodeStatistics(stat, allNodes, 'GA'))
    assert.equal(shapes[0].contracts.length, 2)
    assert.equal(shapes[0].connectedNodes.length, 1)
})

test('readContractType gives null only for a missing entry, and the oracle type for an entry without a usable type', () => {
    assert.equal(readContractType({}, 'C1'), null)
    assert.equal(readContractType(null, 'C1'), null)
    assert.equal(readContractType({contractsInfo: {}}, 'C1'), null)
    assert.equal(readContractType({contractsInfo: {C1: {type: 5}}}, 'C1'), 'oracle')
    assert.equal(readContractType({contractsInfo: {C1: {timeframe: 1}}}, 'C1'), 'oracle')
    assert.equal(readContractType({contractsInfo: {C1: null}}, 'C1'), null)
    assert.equal(readContractType({contractsInfo: {C1: {type: 'dao'}}}, 'C1'), 'dao')
})

test('a null value shows as n/a and a zero stays', () => {
    assert.equal(formatStatValue(null), 'n/a')
    assert.equal(formatStatValue(0), '0')
    assert.equal(formatStatValue('0.14.0'), '0.14.0')
})

test('a contract without a type has no label, and is not labelled as an oracle', () => {
    assert.equal(typeTitle(null), null)
    assert.equal(typeTitle(undefined), null)
    assert.equal(typeTitle(5), null)
    assert.equal(typeTitle('dao'), 'DAO')
    assert.equal(typeTitle('oracle'), typeTitle(readContractType({contractsInfo: {C1: {type: 'oracle'}}}, 'C1')))
    assert.equal(typeTitle(readContractType({}, 'C1')), null)
})
