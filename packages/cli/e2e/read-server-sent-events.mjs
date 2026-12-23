/**
 * The events of a `text/event-stream` body, as the browser's EventSource reads
 * them. NOTE: written here rather than imported from {src}: an e2e test checks
 * the running product from outside, with nothing of its code.
 */
async function* readServerSentEvents(body) {
  let buffered = '';

  for await (const text of body.pipeThrough(new TextDecoderStream())) {
    const messages = (buffered + text).split('\n\n');
    buffered = messages.pop();

    for (const message of messages) {
      const lines = message.split('\n');
      const valueOf = (field) =>
        lines
          .filter((line) => line.startsWith(`${field}:`))
          .map((line) => line.slice(field.length + 1).trim())
          .join('\n');

      yield { event: valueOf('event') || 'message', data: valueOf('data') };
    }
  }
}

export { readServerSentEvents };
