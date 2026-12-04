import { describe, expect, it } from 'vitest';
import { cleanOutputName, looksLikeHeadphones } from './audioOutput';

describe('audio output names', () => {
  it('strips the browser labels', () => {
    expect(cleanOutputName('Default - AirPods Pro (Bluetooth)')).toBe('AirPods Pro');
    expect(cleanOutputName('MacBook Air Speakers (Built-in)')).toBe('MacBook Air Speakers');
    expect(cleanOutputName("Owen's AirPods")).toBe("Owen's AirPods");
  });
  it('tells headphones from speakers', () => {
    expect(looksLikeHeadphones('Default - AirPods Pro (Bluetooth)')).toBe(true);
    expect(looksLikeHeadphones('Default - Beats Studio Buds')).toBe(true);
    expect(looksLikeHeadphones('Default - MacBook Air Speakers (Built-in)')).toBe(false);
    expect(looksLikeHeadphones('JBL Flip 5 Speaker (Bluetooth)')).toBe(false);
    expect(looksLikeHeadphones('Sony WH-1000XM5 (Bluetooth)')).toBe(true);
    expect(looksLikeHeadphones('Mystery Device (Bluetooth)')).toBe(true);
  });
});
