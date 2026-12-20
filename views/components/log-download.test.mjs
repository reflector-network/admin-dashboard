import {test} from 'node:test'
import assert from 'node:assert/strict'
import {getCutNotice} from './log-download.mjs'

test('a log file the node sent whole gives no notice, and neither does an answer without the flag', () => {
    assert.equal(getCutNotice('combined.log', {logFile: 'line', truncated: false}), null)
    for (const older of [{logFile: 'line'}, {logFile: 'line', truncated: 'true'}, {}, null, undefined])
        assert.equal(getCutNotice('combined.log', older), null)
})

test('a log file the node cut gives a notice that names the file and says only its newest lines were sent', () => {
    assert.equal(
        getCutNotice('20261208-1941-01-combined.log', {logFile: 'line', truncated: true}),
        '20261208-1941-01-combined.log is larger than a node sends at once. The download holds only its newest lines.'
    )
})
