import { StringDecoder } from 'node:string_decoder';
import { createZstdDecompress } from 'node:zlib';

const FRAME_MAGIC = 0xfd2fb528;
const SKIPPABLE_MAGIC = 0x184d2a50;

/** Bytes arriving in chunks, read from the front without copying more than asked. */
class ByteQueue {
  private chunks: Buffer[] = [];
  length = 0;

  push(chunk: Buffer) {
    this.chunks.push(chunk);
    this.length += chunk.length;
  }

  take(n: number): Buffer[] {
    const parts: Buffer[] = [];
    while (n > 0) {
      const head = this.chunks[0]!;
      if (head.length <= n) {
        parts.push(head);
        this.chunks.shift();
        n -= head.length;
        this.length -= head.length;
      } else {
        parts.push(head.subarray(0, n));
        this.chunks[0] = head.subarray(n);
        this.length -= n;
        n = 0;
      }
    }
    return parts;
  }

  peek(n: number): Buffer {
    const parts: Buffer[] = [];
    for (const chunk of this.chunks) {
      if (n <= 0) break;
      parts.push(chunk.subarray(0, n));
      n -= chunk.length;
    }
    return Buffer.concat(parts);
  }
}

/**
 * Decompresses a zstd stream frame by frame. Node's own zstd stream stops after the first frame
 * and fails on skippable frames, and the Lichess dumps hold many of both. Frame bounds follow
 * RFC 8878; each frame is decompressed on its own.
 */
export async function* zstdDecompress(input: AsyncIterable<Uint8Array>): AsyncGenerator<Buffer> {
  const queue = new ByteQueue();
  const source = input[Symbol.asyncIterator]();
  const fill = async (n: number) => {
    while (queue.length < n) {
      const next = await source.next();
      if (next.done) return false;
      queue.push(Buffer.from(next.value));
    }
    return true;
  };

  while (await fill(1)) {
    if (!(await fill(8))) throw new Error('the zstd stream ends inside a frame header');
    const magic = queue.peek(4).readUInt32LE(0);
    if ((magic & 0xfffffff0) === SKIPPABLE_MAGIC >>> 0) {
      const size = queue.peek(8).readUInt32LE(4);
      if (!(await fill(8 + size))) throw new Error('the zstd stream ends inside a frame');
      queue.take(8 + size);
      continue;
    }
    if (magic !== FRAME_MAGIC) throw new Error('not a zstd frame');
    const descriptor = queue.peek(5)[4]!;
    const singleSegment = (descriptor >> 5) & 1;
    const checksum = (descriptor >> 2) & 1;
    const dictionaryBytes = [0, 1, 2, 4][descriptor & 3]!;
    const sizeBytes = [singleSegment, 2, 4, 8][descriptor >> 6]!;
    const headerBytes = 5 + (singleSegment ? 0 : 1) + dictionaryBytes + sizeBytes;
    if (!(await fill(headerBytes))) throw new Error('the zstd stream ends inside a frame header');
    const parts = queue.take(headerBytes);
    for (let last = false; !last;) {
      if (!(await fill(3))) throw new Error('the zstd stream ends inside a block header');
      const header = queue.peek(3).readUIntLE(0, 3);
      last = (header & 1) === 1;
      const type = (header >> 1) & 3;
      if (type === 3) throw new Error('a zstd block has the reserved type');
      const size = 3 + (type === 1 ? 1 : header >>> 3);
      if (!(await fill(size))) throw new Error('the zstd stream ends inside a block');
      parts.push(...queue.take(size));
    }
    if (checksum) {
      if (!(await fill(4))) throw new Error('the zstd stream ends inside a checksum');
      parts.push(...queue.take(4));
    }
    const frame = createZstdDecompress();
    frame.end(Buffer.concat(parts));
    for await (const chunk of frame) yield chunk as Buffer;
  }
}

/** Splits text arriving in chunks into lines, without the line breaks. */
export async function* textLines(input: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new StringDecoder('utf8');
  let rest = '';
  for await (const chunk of input) {
    const text = rest + decoder.write(chunk);
    let start = 0;
    for (let end = text.indexOf('\n'); end >= 0; end = text.indexOf('\n', start)) {
      yield text[end - 1] === '\r' ? text.slice(start, end - 1) : text.slice(start, end);
      start = end + 1;
    }
    rest = text.slice(start);
  }
  rest += decoder.end();
  if (rest) yield rest;
}
