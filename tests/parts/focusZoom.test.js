import test from 'node:test';
import assert from 'node:assert/strict';
import { isIOS, stopFocusZoom } from '../../src/focusZoom.js';
import { blurOf } from '../../src/backend/effects.js';

const IPHONE = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',
  maxTouchPoints: 5,
};
const IPAD = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.5 Safari/605.1.15',
  maxTouchPoints: 5,
};
const MAC = { userAgent: IPAD.userAgent, maxTouchPoints: 0 };
const ANDROID = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0 Mobile Safari/537.36',
  maxTouchPoints: 5,
};

test('only an iPhone or an iPad gets a maximum scale, which keeps pinch zoom there and not elsewhere', () => {
  assert.equal(isIOS(IPHONE), true);
  assert.equal(isIOS(IPAD), true);
  assert.equal(isIOS(MAC), false);
  assert.equal(isIOS(ANDROID), false);
  const docOf = () => {
    const meta = {
      content: 'width=device-width,initial-scale=1,viewport-fit=cover',
    };
    return { meta, querySelector: () => meta };
  };
  const phone = docOf();
  stopFocusZoom(phone, IPHONE);
  stopFocusZoom(phone, IPHONE);
  assert.equal(
    phone.meta.content,
    'width=device-width,initial-scale=1,viewport-fit=cover,maximum-scale=1',
  );
  const mac = docOf();
  stopFocusZoom(mac, MAC);
  assert.equal(
    mac.meta.content,
    'width=device-width,initial-scale=1,viewport-fit=cover',
  );
  stopFocusZoom({ querySelector: () => null }, IPHONE);
});

test('how much a list of effects blurs', () => {
  assert.equal(blurOf([]), 0);
  assert.equal(blurOf(null), 0);
  assert.equal(blurOf([{ t: 'grain', v: 20 }]), 0);
  assert.equal(blurOf([{ t: 'blur', b: 8 }]), 8);
  assert.equal(blurOf([{ t: 'blur', b: 8, off: true }]), 0);
  assert.equal(
    blurOf([
      { t: 'blur', b: 3 },
      { t: 'blur', b: 4 },
    ]),
    5,
  );
});
