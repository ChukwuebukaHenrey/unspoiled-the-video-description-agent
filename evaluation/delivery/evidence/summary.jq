def allspans: [.spans[] | recurse(.children[]?)];
.[] | allspans as $all
| [$all[] | select(.op == "gen_ai.chat")] as $calls
| [$all[] | select(.data["gen_ai.tool.name"] == "narrate_action")] as $writer
| {
    traceId,
    duration_ms: (.duration | round),
    model_calls: ($calls | length),
    cache_hits: ([$all[] | select(.data["cache.hit"])] | length),
    "gen_ai.usage.input_tokens": ([$calls[].data["gen_ai.usage.input_tokens"] | tonumber] | add),
    "gen_ai.usage.output_tokens": ([$calls[].data["gen_ai.usage.output_tokens"] | tonumber] | add)
  } + (if ($writer | length) > 0 then {
    "story.action": $writer[0].data["story.action"],
    "story.writer": $writer[0].data["story.writer"]
  } else {
    "gen_ai.tool.name": $all[1].data["gen_ai.tool.name"]
  } end)
