import { useLayoutEffect, useState } from "react";

/** Below this window width the page scrolls as a whole: a scroll box inside a scrolling page is awkward on a phone. */
const NARROW = 768;
/** The scroll area never gets shorter than this, in px. */
const MIN_HEIGHT = 240;
/** The space kept under the table card (the page's bottom padding), in px. */
const BOTTOM_GAP = 24;
/** The space kept above the card when it is scrolled to the top of the window, in px. */
const TOP_GAP = 16;

/**
 * The height for the scrolling body of an antd table (its `scroll.y`) so that the table ends at the bottom of the
 * window: measured from where the element given to `ref` starts, less the table's fixed header and its pagination. It
 * follows window resizes and changes above the element (filters wrapping onto more lines); `undefined` on narrow
 * windows, where the whole page scrolls instead. `ref` is a callback ref, so an element that appears later (after
 * loading) is measured too. `extraBottom` keeps room for what sits under the table inside its card (padding).
 */
export const useFillHeight = (extraBottom = 0): { ref: (element: HTMLElement | null) => void; height: number | undefined } => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (!element) return undefined;
    const measure = () => {
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      if (window.innerWidth < NARROW) {
        setHeight(undefined);
        return;
      }
      const box = element.getBoundingClientRect();
      const top = box.top + window.scrollY;
      const header = element.querySelector(".ant-table-header")?.getBoundingClientRect().height ?? 0;
      const pager = element.querySelector<HTMLElement>(".ant-table-pagination");
      const pagerHeight = pager ? pager.getBoundingClientRect().height + 32 : 0; // with its 16px margins
      const fixed = header + pagerHeight + BOTTOM_GAP + extraBottom + 2;
      // What sits above the table inside its card (tabs, filters), shown with it when the card is scrolled to the top.
      const card = element.closest(".ant-card") ?? element;
      const inCardAbove = box.top - card.getBoundingClientRect().top;
      const belowHere = viewport - top - fixed;
      const wholeWindow = viewport - TOP_GAP - inCardAbove - fixed;
      // Fill the window below the table when there is room; else (much above it) a full window once scrolled to.
      setHeight(Math.max(MIN_HEIGHT, Math.floor(belowHere >= wholeWindow * 0.6 ? belowHere : wholeWindow)));
    };
    measure();
    // What sits above the card (title, filters) can change height without a window resize.
    const observer = new ResizeObserver(measure);
    if (element.parentElement) observer.observe(element.parentElement);
    observer.observe(element); // its fixed header and pagination appear after the first render
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [element, extraBottom]);

  return { ref: setElement, height };
};
