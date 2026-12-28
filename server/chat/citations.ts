// The UI only links single markers, so grouped ones ("[S1, S2]") are rewritten to "[S1][S2]".
// Both patterns run over model output on the event loop, so they must stay linear: each repetition
// starts with a separator and whitespace is only taken after a token, leaving one way to match.
const GROUP = /\[\s*S\d+\s*(?:[,;]\s*S\d+\s*)+\]/g;
// A tail that may still grow into a group: "[", "[S", "[S1", "[S1, S", ...
const OPEN_GROUP = /\[\s*(?:S(?:\d+\s*(?:[,;]\s*(?:S(?:\d+\s*)?)?)*)?)?$/;
// The model is only given a handful of ids, so a longer unfinished group is not one worth waiting for.
const MAX_HELD_CHARS = 200;

export interface MarkerStream {
  push(delta: string): string; // text that is safe to send now
  flush(): string; // whatever is still held when the answer ends
}

export function createMarkerStream(): MarkerStream {
  let held = '';
  return {
    push(delta) {
      const text = (held + delta).replace(GROUP, (group) =>
        (group.match(/S\d+/g) ?? []).map((id) => `[${id}]`).join(''),
      );
      let start = OPEN_GROUP.exec(text)?.index ?? text.length;
      if (text.length - start > MAX_HELD_CHARS) start = text.length;
      held = text.slice(start);
      return text.slice(0, start);
    },
    flush() {
      const rest = held;
      held = '';
      return rest;
    },
  };
}
