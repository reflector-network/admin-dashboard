import {test} from 'node:test'
import assert from 'node:assert/strict'
import {findConfigBefore} from './config-history.mjs'

const e = (id, status) => ({id, status, config: {id}})
const list = [e('6', 'voting'), e('5', 'rejected'), e('4', 'applied'), e('3', 'rejected'), e('2', 'replaced'), e('1', 'replaced')]

test('an applied entry diffs against the earlier applied or replaced one', () => {
    assert.deepEqual(findConfigBefore(list, '4', true), {state: 'found', before: list[4]})
})

test('a proposal diffs against the newest applied config created before it, across statuses', () => {
    assert.deepEqual(findConfigBefore(list, '6', true), {state: 'found', before: list[2]})
    assert.deepEqual(findConfigBefore(list, '3', true), {state: 'found', before: list[4]})
})

test('the first config has none; an incomplete list asks for more', () => {
    assert.deepEqual(findConfigBefore(list, '1', true), {state: 'none'})
    assert.deepEqual(findConfigBefore(list, '1', false), {state: 'more'})
})

test('an entry that is not in the list asks for more, then is missing', () => {
    assert.deepEqual(findConfigBefore(list, '9', false), {state: 'more'})
    assert.deepEqual(findConfigBefore(list, '9', true), {state: 'missing'})
})
