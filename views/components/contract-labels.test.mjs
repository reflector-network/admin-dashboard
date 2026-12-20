import {test} from 'node:test'
import assert from 'node:assert/strict'
import {contractTypeTitle, contractSource} from './contract-labels.mjs'

const contracts = {
    CPULSE: {type: 'oracle', dataSource: 'pubnet'},
    CBEAM: {type: 'oracle_beam', dataSource: 'exchanges'},
    CSUBS: {type: 'subscriptions'},
    CDAO: {type: 'dao'}
}

test('a beam oracle is named BeamOracle and a price oracle PulseOracle', () => {
    assert.equal(contractTypeTitle('oracle_beam'), 'BeamOracle')
    assert.equal(contractTypeTitle('oracle'), 'PulseOracle')
})

test('the subscriptions and DAO contracts have names of their own', () => {
    assert.equal(contractTypeTitle('subscriptions'), 'Subscriptions')
    assert.equal(contractTypeTitle('dao'), 'DAO')
})

test('statistics that name no type are those of a price oracle, as before contract types were reported', () => {
    assert.equal(contractTypeTitle(undefined), 'PulseOracle')
})

test('the source of a contract is the data source the cluster config holds for it', () => {
    assert.equal(contractSource(contracts, 'CPULSE'), 'pubnet')
    assert.equal(contractSource(contracts, 'CBEAM'), 'exchanges')
})

test('a contract without a data source, or one the config does not list, has no source', () => {
    assert.equal(contractSource(contracts, 'CSUBS'), null)
    assert.equal(contractSource(contracts, 'CDAO'), null)
    assert.equal(contractSource(contracts, 'CUNKNOWN'), null)
    assert.equal(contractSource(undefined, 'CPULSE'), null)
    assert.equal(contractSource(null, 'CPULSE'), null)
    assert.equal(contractSource({CPULSE: {type: 'oracle', dataSource: ''}}, 'CPULSE'), null)
    assert.equal(contractSource({CPULSE: {type: 'oracle', dataSource: {name: 'pubnet'}}}, 'CPULSE'), null)
})
