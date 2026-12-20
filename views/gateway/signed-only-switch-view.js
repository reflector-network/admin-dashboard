import React from 'react'
import {Button} from '@stellar-expert/ui-framework'

/**
 * The switch of the node's signedOnly flag. What it shows and whether it can be changed or saved is decided by readSwitch
 * @param {{state: {value: boolean, active: boolean, canSave: boolean}, texts: {label: string, help: string, cannotTell: string},
 * saving: boolean, locked: boolean, onChange: function(boolean), onSave: function}} props - state: the result of readSwitch (not null)
 * @return {JSX.Element}
 */
export default function SignedOnlySwitchView({state, texts, saving, locked, onChange, onSave}) {
    return <div className="space">
        <label>
            <input type="checkbox" checked={state.value} disabled={!state.active || saving || locked}
                   onChange={e => onChange(e.target.checked)}/>&nbsp;
            {texts.label}
        </label>
        <div className="dimmed text-tiny">{texts.help}</div>
        {state.active && <div className="dimmed text-tiny">{texts.cannotTell}</div>}
        {state.canSave && <div className="micro-space">
            <Button disabled={saving || locked} loading={saving} onClick={onSave}>Save</Button>
        </div>}
    </div>
}
