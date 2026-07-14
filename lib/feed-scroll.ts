export function findActiveSlideIndex(root: HTMLElement): number {
  const rootRect = root.getBoundingClientRect();
  const viewportCenter = rootRect.top + rootRect.height / 2;

  let bestIdx = 0;
  let bestDist = Infinity;

  for (const el of root.querySelectorAll<HTMLElement>(".rt-slide[data-index]")) {
    const rect = el.getBoundingClientRect();
    const slideCenter = rect.top + rect.height / 2;
    const dist = Math.abs(slideCenter - viewportCenter);
    const idx = Number(el.dataset.index);
    if (!Number.isNaN(idx) && dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  }

  return bestIdx;
}

export function snapToNearestSlideIfNeeded(root: HTMLElement): void {
  const rootRect = root.getBoundingClientRect();
  const viewportHeight = rootRect.height;
  if (viewportHeight <= 0) return;

  let nearest: HTMLElement | null = null;
  let nearestOffset = Infinity;

  for (const el of root.querySelectorAll<HTMLElement>(".rt-slide[data-index]")) {
    const top = el.getBoundingClientRect().top - rootRect.top;
    const offset = Math.abs(top);
    if (offset < nearestOffset) {
      nearestOffset = offset;
      nearest = el;
    }
  }

  if (!nearest || nearestOffset < 2) return;
  if (nearestOffset <= viewportHeight * 0.06) return;

  root.scrollTo({
    top: nearest.offsetTop,
    behavior: nearestOffset > viewportHeight * 0.3 ? "auto" : "smooth",
  });
}

export function scrollToSlideIndex(
  root: HTMLElement,
  index: number,
  behavior: ScrollBehavior = "smooth",
): void {
  const slide = root.querySelector<HTMLElement>(
    `.rt-slide[data-index="${index}"]`,
  );
  if (!slide) return;
  root.scrollTo({ top: slide.offsetTop, behavior });
}
