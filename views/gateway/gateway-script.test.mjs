import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatCloudInit, gatewayImage} from './gateway-script.mjs'

const key = 'c2lnbmF0dXJlK29mL3RoZStjaGFsbGVuZ2U9PQ=='
const base = {keys: [key], port: '8080'}
const lines = script => script.split('\n').map(line => line.trim())

test('the script names a gateway version, so what a new gateway runs does not depend on the day it is created', () => {
    assert.equal(gatewayImage, 'reflectornet/reflector-gateway:v1.2.1')
    const script = formatCloudInit(base)
    assert.ok(script.startsWith('#cloud-config\n'))
    assert.ok(script.trimEnd().endsWith(` -e GATEWAY_SIGNING_KEY=${key} ${gatewayImage}`))
    assert.doesNotMatch(script, /:latest/)
})

test('the script starts the gateway with GATEWAY_SIGNING_KEY and image v1.2.1', () => {
    const script = formatCloudInit(base)
    assert.ok(script.trimEnd().endsWith(` -e GATEWAY_SIGNING_KEY=${key} reflectornet/reflector-gateway:v1.2.1`))
    //the old name is written in two parts so that no text of the dashboard holds it
    assert.equal(script.includes('GATEWAY_' + 'VALIDATION_KEY'), false)
    assert.equal(gatewayImage, 'reflectornet/reflector-gateway:v1.2.1')
})

test('the published port is open to any address, as it was: a node can move, and its gateways are not set up again', () => {
    const commands = lines(formatCloudInit({...base, port: '8443'}).split('runcmd:\n')[1]).filter(Boolean)
    assert.equal(commands.length, 4)
    assert.equal(commands[0], '- ufw allow 8443/tcp')
    assert.equal(commands[2], '- ufw --force enable')
    assert.ok(commands[3].startsWith('- docker run -d -p 8443:8080 '), commands[3])
    //nothing in the script names an address
    assert.doesNotMatch(formatCloudInit(base), /\d+\.\d+\.\d+\.\d+|DOCKER-USER|iptables/)
})

test('SSH stays open when the firewall is turned on, so the operator can log in to replace the gateway', () => {
    const commands = lines(formatCloudInit(base).split('runcmd:\n')[1]).filter(Boolean)
    const ssh = commands.indexOf('- ufw limit 22/tcp')
    //the rule is there before the firewall starts to refuse what has no rule
    assert.ok(ssh >= 0, commands.join('\n'))
    assert.ok(ssh < commands.indexOf('- ufw --force enable'))
    //one rule for SSH, whatever port the gateway is published on
    assert.equal(lines(formatCloudInit({...base, port: '8443'})).filter(line => line === '- ufw limit 22/tcp').length, 1)
})

test('the container restarts by itself, keeps bounded logs and runs with no privileges it does not need', () => {
    const run = lines(formatCloudInit(base)).find(line => line.includes(' docker run -d '))
    for (const option of ['--restart=unless-stopped', '--log-opt max-size=10m', '--log-opt max-file=5', '--read-only',
        '--cap-drop=ALL', '--security-opt=no-new-privileges', '--name gateway', '-d'])
        assert.ok(run.includes(` ${option} `), option)
})

test('a script with two keys is not made: each gateway holds one key', () => {
    assert.equal(formatCloudInit({keys: ['a2V5', 'b2xk'], port: '8080'}), null)
})

test('the script has no signature setting: a new gateway takes signed requests only', () => {
    const script = formatCloudInit({keys: ['a2V5'], port: '8080', requireSignature: true})
    assert.ok(script.includes('-e GATEWAY_SIGNING_KEY=a2V5 reflectornet/reflector-gateway:v1.2.1'))
    assert.equal(script.includes('GATEWAY_REQUIRE_SIGNATURE'), false)
})

test('there is no script until the port and the key are usable', () => {
    assert.equal(formatCloudInit({...base, port: ''}), null)
    assert.equal(formatCloudInit({...base, port: '70000'}), null)
    assert.equal(formatCloudInit({...base, keys: []}), null)
    assert.equal(formatCloudInit({...base, keys: ['']}), null)
})

test('nothing that could add a command gets into the script', () => {
    assert.equal(formatCloudInit({...base, port: '8080; reboot'}), null)
    assert.equal(formatCloudInit({...base, port: '8080/tcp && id'}), null)
    assert.equal(formatCloudInit({...base, keys: ['key -e X=1 --privileged']}), null)
    assert.equal(formatCloudInit({...base, keys: ['a$(id)']}), null)
})
