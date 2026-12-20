import React from 'react'
import {contractTypeTitle} from './contract-labels.mjs'

export default function ContractType({type}) {
    return <span className="dimmed condensed">
        {contractTypeTitle(type)}
    </span>
}
