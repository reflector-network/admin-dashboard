const titles = {
    subscriptions: 'Subscriptions',
    dao: 'DAO',
    oracle_beam: 'BeamOracle',
    oracle: 'PulseOracle'
}

/**
 * The name a contract type is shown under. Statistics that carry no type are those of a price oracle: nodes reported
 * only price oracles before they reported contract types
 * @param {string} [type] - contract type of the cluster config or of a node's statistics
 * @return {string}
 */
export function contractTypeTitle(type) {
    return Object.hasOwn(titles, type) ? titles[type] : titles.oracle
}

/**
 * The data source of a contract, as the cluster config holds it for price oracles and beams
 * @param {Object<string, {dataSource: string}>} [contracts] - the contracts of the cluster config, by contract id
 * @param {string} contractId - contract id
 * @return {string|null} null for a contract that has no data source, or that the config does not list
 */
export function contractSource(contracts, contractId) {
    const source = contracts?.[contractId]?.dataSource
    return typeof source === 'string' && source.length > 0 ? source : null
}
