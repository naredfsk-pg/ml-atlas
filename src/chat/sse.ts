export interface SseMessage {
  event: string;
  data: string;
}

/**
 * Incremental Server-Sent Events decoder. Network chunks can end in the middle of an event or of a UTF-8
 * character, so both the text decoder and the event buffer carry over to the next chunk.
 */
export function createSseDecoder(): (chunk: Uint8Array) => SseMessage[] {
  const utf8 = new TextDecoder();
  let buffer = '';
  return (chunk) => {
    buffer += utf8.decode(chunk, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    return blocks.flatMap(parseBlock);
  };
}

function parseBlock(block: string): SseMessage[] {
  let event = 'message';
  const data: string[] = [];
  block.split(/\r?\n/).forEach((line) => {
    const [field = '', ...rest] = line.split(':');
    const value = rest.join(':').replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  });
  return data.length > 0 ? [{ event, data: data.join('\n') }] : [];
}
