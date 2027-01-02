import { MAX_VISIBLE_STACK_CARDS } from './notificationStackState.mjs';

const height = 50;
const gap = 6;
const stride = height + gap;
const offsets = [0, 9, 17];

export function curtainLayout(count, open) {
  const visible = Math.min(MAX_VISIBLE_STACK_CARDS, Math.max(0, count));
  const overflow = Math.max(0, count - visible);
  const footerY = visible * stride;
  return {
    visible,
    overflow,
    footerY,
    height: open && visible
      ? footerY - gap + (overflow ? 32 : 0)
      : height + Math.max(0, visible - 1) * 11,
  };
}

export function curtainCardPose(index, open) {
  const depth = open ? 0 : Math.min(index, offsets.length - 1);
  return {
    y: open ? index * stride : offsets[depth],
    scale: 1 - depth * .045,
    opacity: 1 - depth * .22,
    zIndex: 30 - index * 10,
  };
}
