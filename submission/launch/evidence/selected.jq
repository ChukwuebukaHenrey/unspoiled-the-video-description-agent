def ms: ((. * 100 | round)/100 | tostring) + " ms";
.spans[0] as $r
| [$r | recurse(.children[]?) | select(.op=="gen_ai.chat")] as $calls
| "traceId  " + .traceId,
  ("  " + $r.op + "  " + ($r.duration|ms) + "  span.status=" + $r.data["span.status"]),
  ("  voice.outcome=" + $r.data["voice.outcome"] + "  voice.evidence=" + $r.data["voice.evidence"]),
  (if ($calls|length)==0 then "  gen_ai.chat  0 calls" else
   ($calls[] | ("  " + .op + "  " + (.duration|ms) + "  span.status=" + .data["span.status"]),
    ("  gen_ai.usage.input_tokens=" + (.data["gen_ai.usage.input_tokens"] // "n/a") +
     "  gen_ai.usage.output_tokens=" + (.data["gen_ai.usage.output_tokens"] // "n/a")))
  end), ""
