import { zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { textLines, zstdDecompress } from './zstd.js';

const skippable = (size: number) => {
  const frame = Buffer.alloc(8 + size, 7);
  frame.writeUInt32LE(0x184d2a53, 0);
  frame.writeUInt32LE(size, 4);
  return frame;
};

async function* chunked(data: Buffer, size: number) {
  for (let i = 0; i < data.length; i += size) yield data.subarray(i, i + size);
}

async function collect<T>(items: AsyncIterable<T>) {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
}

const text = async (data: Buffer, size: number) =>
  Buffer.concat(await collect(zstdDecompress(chunked(data, size)))).toString();

describe('zstdDecompress', () => {
  const big = 'a,b,c\n'.repeat(50_000);
  const data = Buffer.concat([
    skippable(4),
    zstdCompressSync(Buffer.from(big)),
    skippable(0),
    zstdCompressSync(Buffer.from('second\n')),
    zstdCompressSync(Buffer.alloc(0)),
  ]);

  it('reads every frame and skips the skippable ones, whatever the chunk size', async () => {
    for (const size of [1, 7, 4096, data.length]) {
      expect(await text(data, size)).toBe(`${big}second\n`);
    }
  });

  it('fails on a cut stream instead of ending quietly', async () => {
    await expect(text(data.subarray(0, data.length - 20), 64)).rejects.toThrow(/ends inside/);
  });

  it('fails on data that is not zstd', async () => {
    await expect(text(Buffer.from('PuzzleId,FEN\n'), 64)).rejects.toThrow(/not a zstd frame/);
  });
});

describe('textLines', () => {
  it('splits lines across chunks and characters across bytes', async () => {
    const bytes = Buffer.from('é1\r\nline 2\nlast');
    const chunks = [bytes.subarray(0, 1), bytes.subarray(1, 6), bytes.subarray(6)];
    expect(await collect(textLines(chunked(Buffer.concat(chunks), 1)))).toEqual([
      'é1',
      'line 2',
      'last',
    ]);
  });
});
