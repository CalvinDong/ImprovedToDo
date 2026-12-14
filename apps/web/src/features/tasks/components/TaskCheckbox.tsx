interface Props{
    checked: boolean;
    onChange: (checked: boolean) => void;
    /** Needed where nothing else names the checkbox */
    label?: string;
    disabled?: boolean;
    size?: "sm";
}

export default function Checkbox({ checked, onChange, label, disabled, size } : Props){
    return(
        <input
            type="checkbox"
            checked={checked}
            aria-label={label}
            disabled={disabled}
            className={`
                checkbox ${size === "sm" ? "checkbox-sm" : ""}
                checked:bg-primary/80 checked:text-primary-content/40
            `}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChange(e.target.checked)}
        >
        </input>
    );
}
