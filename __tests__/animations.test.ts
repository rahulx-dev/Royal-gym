import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Lottie Animation Assets Integrity', () => {
  const animationsDir = path.resolve(__dirname, '../assets/animations');
  const expectedFiles = [
    'confetti.json',
    'success.json',
    'delete.json',
    'plane.json',
    'toggle.json',
  ];

  it('contains all 5 standardized animation files', () => {
    expectedFiles.forEach((file) => {
      const filePath = path.join(animationsDir, file);
      expect(fs.existsSync(filePath), `File ${file} should exist`).toBe(true);
    });
  });

  it('each animation file contains valid Lottie JSON schema', () => {
    expectedFiles.forEach((file) => {
      const filePath = path.join(animationsDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      const json = JSON.parse(content);

      // Verify essential Lottie properties
      expect(json).toHaveProperty('v'); // Lottie version
      expect(json).toHaveProperty('fr'); // Frame rate
      expect(json).toHaveProperty('ip'); // In-point
      expect(json).toHaveProperty('op'); // Out-point
      expect(json).toHaveProperty('layers'); // Layers array
      expect(Array.isArray(json.layers)).toBe(true);
    });
  });

  it('keeps total animation bundle size ultra-compact (under 300 KB)', () => {
    let totalBytes = 0;
    expectedFiles.forEach((file) => {
      const filePath = path.join(animationsDir, file);
      const stat = fs.statSync(filePath);
      totalBytes += stat.size;
    });

    const totalKb = totalBytes / 1024;
    expect(totalKb).toBeLessThan(300);
  });
});
