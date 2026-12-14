interface Props {
    /** The edge of the scroll area it sits on: below a top bar, or above a footer. */
    edge: "top" | "bottom";
    /** Shown while content is passing under that edge. */
    visible: boolean;
    /** The background the content fades into, matching the bar or footer. */
    background: "base-200" | "base-300";
}

// Written out in full so that Tailwind finds every class.
const SIDES = {
    top: {
        position: "top-full",
        fade: "bg-linear-to-b [mask-image:linear-gradient(to_bottom,black,transparent)]",
    },
    bottom: {
        position: "bottom-full",
        fade: "bg-linear-to-t [mask-image:linear-gradient(to_top,black,transparent)]",
    },
};
const BACKGROUNDS = { "base-200": "from-base-200", "base-300": "from-base-300" };

/**
 * A band that blurs and fades content into a bar it is scrolling under. Place it
 * in the bar, which must be positioned (such as sticky).
 */
export default function ScrollFade({ edge, visible, background }: Props) {
    const { position, fade } = SIDES[edge];

    return (
        <div
            aria-hidden="true"
            data-scroll-fade={edge}
            data-state={visible ? "shown" : "hidden"}
            className={`pointer-events-none absolute inset-x-0 ${position} h-16 transition-opacity duration-200 ${
                visible ? "opacity-100" : "opacity-0"
            }`}
        >
            <div
                className={`absolute inset-0 ${fade} ${BACKGROUNDS[background]} to-transparent backdrop-blur-[2px]`}
            />
        </div>
    );
}
