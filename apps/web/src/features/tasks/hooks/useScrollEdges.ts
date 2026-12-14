import { useEffect, useState } from "react";

export interface ScrollEdges {
    /** Content has been scrolled up past the top edge. */
    isMoreAbove: boolean;
    /** Content carries on past the bottom edge. */
    isMoreBelow: boolean;
}

const NO_EDGES: ScrollEdges = { isMoreAbove: false, isMoreBelow: false };

/**
 * Whether the element has more to scroll to above or below what is shown. Kept
 * current as it scrolls and as it or its content changes size, such as while
 * notes are typed or tasks are added.
 */
export function useScrollEdges(scroller: HTMLElement | null): ScrollEdges {
    const [edges, setEdges] = useState(NO_EDGES);

    useEffect(() => {
        if (!scroller) return;

        // A pixel of leeway, as scroll positions can be fractional.
        const update = () => {
            const isMoreAbove = scroller.scrollTop > 1;
            const isMoreBelow =
                scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1;
            setEdges((current) =>
                current.isMoreAbove === isMoreAbove && current.isMoreBelow === isMoreBelow
                    ? current
                    : { isMoreAbove, isMoreBelow }
            );
        };

        scroller.addEventListener("scroll", update, { passive: true });
        // Observing also reports the starting sizes, which gives the first update.
        const observer = new ResizeObserver(update);
        observer.observe(scroller);
        if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);

        return () => {
            scroller.removeEventListener("scroll", update);
            observer.disconnect();
        };
    }, [scroller]);

    return scroller ? edges : NO_EDGES;
}

/** The nearest element around this one that scrolls vertically, if any. */
export function findScrollParent(element: HTMLElement): HTMLElement | null {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const { overflowY } = getComputedStyle(parent);
        if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
            return parent;
        }
    }
    return null;
}

/** The element's height, kept current as it changes size. */
export function useElementHeight(element: HTMLElement | null): number {
    const [height, setHeight] = useState(0);

    useEffect(() => {
        if (!element) return;
        const update = () => setHeight(element.getBoundingClientRect().height);
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, [element]);

    return height;
}

/**
 * Whether a sticky heading at the start of its section is pinned with some of
 * the section scrolled under it. Not once the section's end has pushed it off.
 */
export function useIsPinnedOverContent(
    heading: HTMLElement | null,
    scroller: HTMLElement | null
): boolean {
    const [isPinned, setIsPinned] = useState(false);

    useEffect(() => {
        const section = heading?.parentElement;
        if (!heading || !section || !scroller) return;

        // Half a pixel of leeway, as positions can be fractional.
        const update = () => {
            const headingBox = heading.getBoundingClientRect();
            const sectionBox = section.getBoundingClientRect();
            setIsPinned(
                headingBox.top > sectionBox.top + 0.5 && sectionBox.bottom > headingBox.bottom + 0.5
            );
        };

        scroller.addEventListener("scroll", update, { passive: true });
        const observer = new ResizeObserver(update);
        observer.observe(scroller);
        observer.observe(section);
        return () => {
            scroller.removeEventListener("scroll", update);
            observer.disconnect();
        };
    }, [heading, scroller]);

    return heading && scroller ? isPinned : false;
}
