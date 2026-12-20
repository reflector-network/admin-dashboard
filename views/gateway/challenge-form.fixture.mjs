//Values for the tests of the challenge forms; only tests import this module

const base64Of = bytes => Buffer.from(bytes).toString('base64')

//the base64 of 32 bytes, a form the page signs
export const valid32 = base64Of(new Uint8Array(32).fill(7))

//the last character changed to one that does not round-trip
export const looseLastCharacter = valid32.slice(0, 42) + 'B='

//every value that is no challenge in a form the node or the page makes
export const refusedChallenges = [
    '0B8E6A0C-4F1D-4C53-9A54-6A1F3F8F2D11',
    base64Of(new Uint8Array(31).fill(7)),
    base64Of(new Uint8Array(33).fill(7)),
    valid32.slice(0, -1),
    looseLastCharacter,
    'other text', '?', '&',
    '', {}, 5, null, undefined
]
