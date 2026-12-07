import { describe, expect, it } from 'vitest';
import {
  estimateBase64Bytes,
  formatFirestoreActionError,
  getTotalImageBytes,
  MAX_AI_JOB_IMAGE_BYTES,
} from '../src/lib/images';

describe('image byte budget and Firestore error classification', () => {
  it('measures actual UTF-8 dataUrl string length so Firestore 1 MiB limit is never exceeded', () => {
    const sample = 'data:image/jpeg;base64,' + 'A'.repeat(100_000);
    expect(estimateBase64Bytes(sample)).toBe(sample.length);
    expect(getTotalImageBytes([sample, sample])).toBe(sample.length * 2);
    expect(MAX_AI_JOB_IMAGE_BYTES).toBeLessThan(750 * 1024);
  });

  it('distinguishes Firestore size limit errors from permission errors', () => {
    const sizeMsg = formatFirestoreActionError(
      { code: 'invalid-argument', message: 'The size of the document exceeds the maximum allowed size of 1,048,576 bytes' },
      'fallback'
    );
    expect(sizeMsg.toLowerCase()).toContain('for store');

    const permMsg = formatFirestoreActionError(
      { code: 'permission-denied', message: 'Missing or insufficient permissions.' },
      'fallback'
    );
    expect(permMsg.toLowerCase()).toContain('tillatelse');
  });
});
