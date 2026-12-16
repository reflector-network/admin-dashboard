//Computed with reflector-shared 7.3.0's `Config.getHash` and `Config.getSignaturePayloadHash`: two approvals and one
//rejection by the three keys of the node set. Only public keys and signatures are kept here.

export const config = {
    contracts: {
        CAJY7DLA26WXKZ6OCXS6WEXEWOLHBJESJPKOW6W6PGKA6AQ7FO4EGRRC: {
            admin: 'GBFHIM73LD3FI4NJGDRQ6OEK2LNJTJMHKOYGC6OBGI5U6CCUYGOI6PIY',
            assets: [
                {
                    code: 'BTC',
                    type: 2
                },
                {
                    code: 'ETH',
                    type: 2
                },
                {
                    code: 'XLM',
                    type: 2
                }
            ],
            baseAsset: {
                code: 'USD',
                type: 2
            },
            cacheSize: 256,
            contractId: 'CAJY7DLA26WXKZ6OCXS6WEXEWOLHBJESJPKOW6W6PGKA6AQ7FO4EGRRC',
            dataSource: 'exchanges',
            fee: 10000000,
            feeConfig: {
                fee: '100000',
                token: 'CDIH7FR4FO32HTDUVEIOKHFAA5NRSTNECKUTON4ID4IFUVIVNKMI6FPQ'
            },
            period: 86400000,
            timeframe: 300000,
            type: 'oracle'
        },
        CB6JSPJIW4H5MJSSUYHNZLQP2QM6OWWTJVN2OL6BGABNRCMQNC2VQTAV: {
            admin: 'GBFHIM73LD3FI4NJGDRQ6OEK2LNJTJMHKOYGC6OBGI5U6CCUYGOI6PIY',
            assets: [
                {
                    code: 'EUR',
                    type: 2
                },
                {
                    code: 'XAU',
                    type: 2
                }
            ],
            baseAsset: {
                code: 'USD',
                type: 2
            },
            contractId: 'CB6JSPJIW4H5MJSSUYHNZLQP2QM6OWWTJVN2OL6BGABNRCMQNC2VQTAV',
            dataSource: 'forex',
            fee: 10000000,
            feeConfig: {
                fee: '250000000000000000000',
                token: 'CDIH7FR4FO32HTDUVEIOKHFAA5NRSTNECKUTON4ID4IFUVIVNKMI6FPQ'
            },
            period: 86400000,
            timeframe: 300000,
            type: 'oracle_beam'
        },
        CBTBP26ZL4VRE5XE4ZHCSDJI3LJI3YDWKI65XMBXQC3LNCJNDV66WASC: {
            admin: 'GBFHIM73LD3FI4NJGDRQ6OEK2LNJTJMHKOYGC6OBGI5U6CCUYGOI6PIY',
            contractId: 'CBTBP26ZL4VRE5XE4ZHCSDJI3LJI3YDWKI65XMBXQC3LNCJNDV66WASC',
            depositParams: {
                '0': '1000000000000',
                '1': 5000000000,
                '2': '0'
            },
            developer: 'GBFHIM73LD3FI4NJGDRQ6OEK2LNJTJMHKOYGC6OBGI5U6CCUYGOI6PIY',
            fee: 10000000,
            initAmount: '100000000000000',
            startDate: 1700000000,
            token: 'CDIH7FR4FO32HTDUVEIOKHFAA5NRSTNECKUTON4ID4IFUVIVNKMI6FPQ',
            type: 'dao'
        },
        CCYXA6ZH2YHRHBCLPW5IQXJZECQ4L3SBOS4LEYU7ZLJHLVTXFLXEG5LG: {
            admin: 'GBFHIM73LD3FI4NJGDRQ6OEK2LNJTJMHKOYGC6OBGI5U6CCUYGOI6PIY',
            baseFee: 100,
            contractId: 'CCYXA6ZH2YHRHBCLPW5IQXJZECQ4L3SBOS4LEYU7ZLJHLVTXFLXEG5LG',
            fee: 10000000,
            token: 'CDIH7FR4FO32HTDUVEIOKHFAA5NRSTNECKUTON4ID4IFUVIVNKMI6FPQ',
            type: 'subscriptions'
        }
    },
    minDate: 0,
    network: 'testnet',
    nodes: {
        GB6PXG5FE5TGPY5H2UD5POYMBDXGSECNEEHAWFWIEROYS4AL3OABEUUW: {
            domain: 'node2.example.com',
            pubkey: 'GB6PXG5FE5TGPY5H2UD5POYMBDXGSECNEEHAWFWIEROYS4AL3OABEUUW',
            url: 'wss://node2.example.com:30347'
        },
        GBOHH5YMY2FSWR7HG5OAWT4YEGOWMRT45HZEA435KK3K42LMPYHZO36Z: {
            domain: 'node0.example.com',
            pubkey: 'GBOHH5YMY2FSWR7HG5OAWT4YEGOWMRT45HZEA435KK3K42LMPYHZO36Z',
            url: 'wss://node0.example.com:30347'
        },
        GDWCMRYWSOLDP2C6T5AYKHTM3ZP6ABLUVMPNQTMALWQIMWCK3IW6UQDJ: {
            domain: 'node1.example.com',
            pubkey: 'GDWCMRYWSOLDP2C6T5AYKHTM3ZP6ABLUVMPNQTMALWQIMWCK3IW6UQDJ',
            url: 'wss://node1.example.com:30347'
        }
    },
    priceHeartbeat: 7200000,
    systemAccount: 'GC6QHOVHIQXC4DFKSQ5YYCA5K2C5BWOHPJHNB4ZXLVAZZ4NJSFT5NIBB',
    wasmHash: {
        oracle: {
            hash: '54656b61aaea31a7626ff171b8c47d1352145c9b31a0a7d0b5a519f37020c12d',
            type: 'oracle'
        },
        oracle_beam: {
            hash: '79ff2e76cbb5e36b80318532187ff6e28e678b389c73591d1305a8f7577b8355',
            type: 'oracle_beam'
        }
    }
}

export const hash = '9cf18c15d5225fbefc29f30f9cf1264d7c0316c214da93663aeae6bef417b67f'

export const pubkeys = [
    'GBOHH5YMY2FSWR7HG5OAWT4YEGOWMRT45HZEA435KK3K42LMPYHZO36Z',
    'GDWCMRYWSOLDP2C6T5AYKHTM3ZP6ABLUVMPNQTMALWQIMWCK3IW6UQDJ',
    'GB6PXG5FE5TGPY5H2UD5POYMBDXGSECNEEHAWFWIEROYS4AL3OABEUUW'
]

export const signatures = [
    {
        pubkey: 'GBOHH5YMY2FSWR7HG5OAWT4YEGOWMRT45HZEA435KK3K42LMPYHZO36Z',
        signature: 'bfafbd72d894674f4e23f0d4ab66bb41d797d381fd97d248f2a666b943fda6ab45fa980ec373c302ca5274570d9f85f3ce0bf80949e13d5a13e5171ead602f04',
        nonce: 1765880000000,
        rejected: false
    },
    {
        pubkey: 'GDWCMRYWSOLDP2C6T5AYKHTM3ZP6ABLUVMPNQTMALWQIMWCK3IW6UQDJ',
        signature: '9cbb9d3cafcf869e1f274cdd15f9e686a96f2d6ab08e94a95530f8fd36cd63f5a14d3eb5cf4e0804d9999ca8dd6ef47a912b3c0c795f9ed5ed1ef73ce5a1e403',
        nonce: 1765880060000,
        rejected: false
    },
    {
        pubkey: 'GB6PXG5FE5TGPY5H2UD5POYMBDXGSECNEEHAWFWIEROYS4AL3OABEUUW',
        signature: '9bda0209e3b3d89c9eaeb372b5d11dd6bf110226502bb46776da0626a0ac10047e09d8c03ff3ec14fd33283cbb48acace4eff818434e154e730228cfb08f060a',
        nonce: 1765880120000,
        rejected: true
    }
]

export const payloadHashes = [
    '31c7bcac02bac4acca5df88cc0a5ec67787bb9153ddf31f6d6b91e4cdd34382a',
    'c97dea9674913d9e0cf3219c38a3fa5616808efa6b5e3e54b7a21549b597a439',
    '10a0cc6f5038f450ac6cbb2cdf0fe90793f3c8b8bdf67f39d307c841ead3a926'
]
