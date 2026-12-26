# Use on one "sentry trace view ... --json" export per input file.
# No user content, session identifiers, service URLs or raw envelopes.
{traceId, spans: [.spans[] | recurse(.children[]?) |
  {op, duration_ms:.duration, status:.data["span.status"],
   tool:.data["gen_ai.tool.name"], model:.data["gen_ai.request.model"],
   input_tokens:.data["gen_ai.usage.input_tokens"], output_tokens:.data["gen_ai.usage.output_tokens"],
   outcome:.data["voice.outcome"], evidence:.data["voice.evidence"], failure:.data["voice.failure"]}
  | with_entries(select(.value != null))]}
