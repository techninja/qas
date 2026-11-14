/**
 * Button atom — Tailwind-styled, action-first API.
 * @module components/atoms/app-button
 */

import { html, define, dispatch } from 'hybrids';

const COLOR_MAP = {
  cyan: [
    'bg-cyan-600/25 hover:bg-cyan-600/35 text-cyan-200 border-cyan-500/40',
    'bg-cyan-600 hover:bg-cyan-500 text-white border-cyan-500',
  ],
  rose: [
    'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40',
    'bg-rose-600 hover:bg-rose-500 text-white border-rose-500',
  ],
  amber: [
    'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/50',
    'bg-amber-500 hover:bg-amber-400 text-white border-amber-400',
  ],
  sky: [
    'bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border-sky-500/40',
    'bg-sky-600 hover:bg-sky-500 text-white border-sky-500',
  ],
  emerald: [
    'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40',
    'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500',
  ],
  indigo: [
    'bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border-indigo-500/40',
    'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500',
  ],
  slate: [
    'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700',
    'bg-slate-700 hover:bg-slate-600 text-white border-slate-600',
  ],
};

function classes({ color, variant, mono, size, disabled }) {
  const [tint, solid] = COLOR_MAP[color] ?? COLOR_MAP.slate;
  const base =
    'border transition font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const font = mono ? 'font-mono' : '';
  const sz =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs rounded-lg'
      : size === 'icon'
        ? 'w-6 h-6 rounded flex items-center justify-center text-xs'
        : 'px-2.5 py-1 text-xs rounded';
  const col =
    variant === 'solid'
      ? solid
      : variant === 'ghost'
        ? 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
        : tint;
  return [base, font, sz, col].filter(Boolean).join(' ');
}

function handleClick(host, e) {
  if (host.disabled) {
    e.preventDefault();
    return;
  }
  if (typeof host.action === 'function') host.action(e);
  dispatch(host, 'press', { bubbles: true });
}

/** @type {import('hybrids').Component} */
export default define({
  tag: 'app-button',
  label: '',
  color: 'slate',
  variant: 'tint',
  mono: false,
  size: 'xs',
  disabled: false,
  action: null,
  render: {
    value: (host) => html`
      <button class="${classes(host)}" disabled="${host.disabled}" onclick="${handleClick}">
        <slot>${host.label}</slot>
      </button>
    `,
    shadow: false,
  },
});
