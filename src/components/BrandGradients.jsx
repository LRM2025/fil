import { memo } from 'react';

function BrandGradients() {
  return (
    <svg
      width="0"
      height="0"
      style={{
        position: 'absolute',
      }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="gMod" x1="0" y1="0" x2="1" y2="1">
          <stop
            offset="0"
            style={{
              stopColor: 'var(--c1)',
            }}
          />
          <stop
            offset=".55"
            style={{
              stopColor: 'var(--c2)',
            }}
          />
          <stop
            offset="1"
            style={{
              stopColor: 'var(--c3)',
            }}
          />
        </linearGradient>
        <linearGradient id="gWarm" x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0"
            style={{
              stopColor: 'var(--c1)',
            }}
          />
          <stop
            offset="1"
            style={{
              stopColor: 'var(--c2)',
            }}
          />
        </linearGradient>
        <linearGradient id="gCool" x1="0" y1="0" x2="1" y2="1">
          <stop
            offset="0"
            style={{
              stopColor: 'var(--c2)',
            }}
          />
          <stop
            offset="1"
            style={{
              stopColor: 'var(--c3)',
            }}
          />
        </linearGradient>
        <linearGradient
          id="gV"
          x1="0"
          y1="0"
          x2="0"
          y2="24"
          gradientUnits="userSpaceOnUse"
        >
          <stop
            offset="0"
            style={{
              stopColor: 'var(--c1)',
            }}
          />
          <stop
            offset=".5"
            style={{
              stopColor: 'var(--c2)',
            }}
          />
          <stop
            offset="1"
            style={{
              stopColor: 'var(--c3)',
            }}
          />
        </linearGradient>
      </defs>
    </svg>
  );
}
export default memo(BrandGradients);
