//The gateway release the script installs. A version is named, and not `latest`, so that what a new gateway runs is
//decided by a dashboard release and not by the day the gateway happens to be created
export const gatewayImage = 'reflectornet/reflector-gateway:v1.1.0'

/**
 * The cloud-init script that turns a host with Docker into a gateway. The published port stays open to any address:
 * a node can move to another server or address, and a gateway is not configured again after it is created, so the
 * port cannot be tied to the node's address. What keeps others out is the gateway's key. The script turns the host's
 * firewall on, which refuses every port that has no rule: SSH gets one, limited against repeated connections, because
 * the operator logs in to the host to replace the gateway. Every value is checked before it gets into the script,
 * because the script runs as root on the new host
 * @param {{keys: string[], port: string|number}} params - the validation key, or the new
 * and the old one while a key is being changed; the port to publish
 * @return {string|null} the script, or null while a value is missing or is not what it has to be
 */
export function formatCloudInit({keys, port}) {
    const publishedPort = Number(port)
    if (!/^\d{1,5}$/.test(String(port)) || publishedPort < 1 || publishedPort > 65535)
        return null
    //a key is the base64 of a signature
    if (!Array.isArray(keys) || !keys.length || !keys.every(key => typeof key === 'string' && /^[A-Za-z0-9+/=]+$/.test(key)))
        return null
    const options = [
        `-p ${publishedPort}:8080`,
        '--name gateway',
        '--restart=unless-stopped',
        '--log-opt max-size=10m',
        '--log-opt max-file=5',
        '--read-only',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        `-e GATEWAY_VALIDATION_KEY=${keys.join(',')}`
    ]
    return `#cloud-config
runcmd:
  - ufw allow ${publishedPort}/tcp
  - ufw limit 22/tcp
  - ufw --force enable
  - docker run -d ${options.join(' ')} ${gatewayImage}
`
}
