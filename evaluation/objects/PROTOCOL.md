# Object and movement checks

This is a development test. The same two shots prompted the work. Start from the [Sintel trial](../transfer/REPORT.md), version `fba9e7c`. Use the original five-window import after cut detection. Check the four edited lines and both deliberate errors from the last visual review. Also check the six single-change variants in [cases.json](cases.json). Report the original six and new six separately. A variant is not a new scene.

Count a line as cleared only with explicit visual support. For the agent, require KEEP. Count a mistake as detected only with a conflict or REWRITE respectively. Count unknowns, holds, missing calls, guards and failures separately. Never count a human override as a correct automatic decision. A successful rerun must still flag the invented bow action and the reversed handoff. Also verify guards for early names and overruns. Keep all expected values out of inference, and all proposed lines out of the image observation step.

Use the current models on the local CPU. Record the costs of uncached checks separately from reuse of an observation for the same shot. Use the prior 16-case GPU evidence as a regression replay and label it separately from fresh inference. Check that no image later than the narration window can contribute, even if the saved preview includes a longer tail.
